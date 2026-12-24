/*
 * Copyright (c) 2023 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { createDisposableTempDir } from '@nordicsemiconductor/pc-nrfconnect-shared/main';
import { dialog } from 'electron';
import { moveFile } from 'move-file';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { inRenderer as appInstallProgress } from '../../ipc/appInstallProgress';
import {
    appExists,
    type AppSpec,
    type DownloadableApp,
    failedDownloadableAppInstall,
    failureReadingFile,
    type InstallDownloadableAppResult,
    type InstallResult,
    successfulDownloadableAppInstall,
    successfulInstall,
} from '../../ipc/apps';
import { getAppsLocalDir, getAppsRootDir } from '../config';
import describeError from '../describeError';
import { deleteFile, listFiles, untar } from '../fileUtil';
import { mkdir } from '../mkdir';
import { downloadFractionName, downloadToFile } from '../net';
import {
    assertPreparedNrfutilModules,
    sandboxFractionNames,
} from '../nrfutilModules';
import {
    addDownloadAppData,
    addInstalledAppData,
    getLocalApp,
    installedAppPath,
    isInstalled,
    localApp,
    readAppInfo,
    readAppInfoFile,
    writeAppInfo,
} from './app';
import {
    handleDownloadError,
    handleSandboxError,
    InstallDownloadableAppError,
} from './InstallDownloadableAppError';
import { getSource } from './sources/sources';

const extractNpmPackage = async (
    appName: string,
    tgzFile: string,
    destinationDir: string,
) => {
    using tempDir = createDisposableTempDir();
    const appDir = path.join(tempDir.path, appName);

    await untar(tgzFile, appDir, 1);
    await moveFile(appDir, destinationDir);
};

/*
 * Get the app name from the given *.tgz archive file. Expects the
 * file name to be on the form "{name}-{version}.tgz".
 */
export const getNameFromNpmPackage = (tgzFile: string) => {
    const fileName = path.basename(tgzFile);
    const lastDash = fileName.lastIndexOf('-');
    if (lastDash > 0) {
        return fileName.substring(0, lastDash);
    }
    return null;
};

export const installLocalApp = async (
    tgzFilePath: string,
): Promise<InstallResult> => {
    // Determine app name and path
    const appName = getNameFromNpmPackage(tgzFilePath);
    if (!appName) {
        return failureReadingFile(
            `Unable to get app name from archive: \`${tgzFilePath}\`. ` +
                `Expected file name format: \`{name}-{version}.tgz.\``,
        );
    }
    const appPath = installedAppPath(localApp(appName));

    // Check if app exists
    if (fs.existsSync(appPath)) {
        return appExists(appName, appPath);
    }

    // Extract app package
    mkdir(appPath);
    try {
        await extractNpmPackage(appName, tgzFilePath, appPath);
    } catch (error) {
        fs.rmSync(appPath, { recursive: true, force: true });
        return failureReadingFile(
            `Unable to extract app archive \`${tgzFilePath}\`.`,
            error,
        );
    }

    const app = getLocalApp(appName);

    if (app.name !== appName) {
        fs.rmSync(appPath, { recursive: true, force: true });
        return failureReadingFile(
            `According to the filename \`${tgzFilePath}\`, the app should ` +
                `be called \`${appName}\`, but internally it is called ` +
                `\`${app.name}\`.`,
        );
    }

    return successfulInstall(app);
};

export const removeLocalApp = (appName: string) =>
    fs.rmSync(installedAppPath(localApp(appName)), {
        recursive: true,
        force: true,
    });

const deleteFileOnSuccess = (result: InstallResult, tgzFilePath: string) => {
    if (result.type === 'success') {
        deleteFile(tgzFilePath);
    }
};

const showErrorOnUnreadableFile = (result: InstallResult) => {
    if (
        result.type === 'failure' &&
        result.errorType === 'error reading file'
    ) {
        dialog.showErrorBox('Failed to install local app', result.errorMessage);
    }
};

const shouldRemoveExistingApp = (tgzFilePath: string, appPath: string) => {
    const clickedButton = dialog.showMessageBoxSync({
        type: 'question',
        title: 'Existing app directory',
        message:
            `Tried to extract archive ${tgzFilePath}, ` +
            `but app directory ${appPath} already exists.\n\n` +
            'Do you want to remove existing app in order to extract the archive?',
        buttons: ['Remove', 'Cancel'],
    });

    return clickedButton === 0;
};

const confirmOverwritingOnExistingApp = async (
    result: InstallResult,
    tgzFilePath: string,
) => {
    if (
        result.type === 'failure' &&
        result.errorType === 'error because app exists' &&
        shouldRemoveExistingApp(tgzFilePath, result.appPath)
    ) {
        fs.rmSync(result.appPath, { recursive: true, force: true });
        const resultOfRetry = await installLocalApp(tgzFilePath);

        if (resultOfRetry.type === 'success') {
            deleteFile(tgzFilePath);
        }
    }
};

export const installAllLocalAppArchives = () => {
    const tgzFiles = listFiles(getAppsLocalDir(), /\.tgz$/);
    return tgzFiles.reduce(
        (prev, tgzFile) =>
            prev.then(async () => {
                const tgzFilePath = path.join(getAppsLocalDir(), tgzFile);

                const result = await installLocalApp(tgzFilePath);

                deleteFileOnSuccess(result, tgzFilePath);
                await confirmOverwritingOnExistingApp(result, tgzFilePath);
                showErrorOnUnreadableFile(result);
            }),
        Promise.resolve<unknown>(undefined),
    );
};

const removeInstallMetaData = (app: AppSpec) => {
    const appInfo = readAppInfo(app);
    delete appInfo.installed;

    writeAppInfo(
        appInfo,
        getSource(app.source)!, // eslint-disable-line @typescript-eslint/no-non-null-assertion
    );
};

export const removeDownloadableApp = async (app: AppSpec) => {
    const appPath = installedAppPath(app);
    if (!appPath.includes('node_modules')) {
        throw new Error(
            'Sanity check failed when trying ' +
                `to remove app directory ${appPath}. The directory does not ` +
                'have node_modules in its path.',
        );
    }

    removeInstallMetaData(app);

    using tempDir = createDisposableTempDir();
    await moveFile(appPath, path.join(tempDir.path, 'to-be-deleted'));
};

const verifyShasum = async (filePath: string, expectedShasum?: string) => {
    const hasher = crypto.createHash('sha1');
    try {
        // eslint-disable-next-line no-restricted-syntax
        for await (const chunk of fs.createReadStream(filePath)) {
            hasher.update(chunk);
        }
    } catch (error) {
        throw new InstallDownloadableAppError(
            'Failed to read the downloaded app.',
            error,
        );
    }
    const computedShasum = hasher.digest('hex');

    if (expectedShasum != null && expectedShasum !== computedShasum) {
        throw new InstallDownloadableAppError(
            'The downloaded app is corrupted.',
            new Error(
                `Shasum verification failed for ${filePath}. Expected ` +
                    `'${expectedShasum}', but got '${computedShasum}'.`,
            ),
        );
    }
};

const determineDownloadParams = (app: AppSpec, version?: string) => {
    const appInfo = readAppInfoFile(app);
    const versionToInstall = appInfo.versions[version ?? appInfo.latestVersion];

    if (versionToInstall == null) {
        throw new Error(`No tarball found for ${app.name}@${version}`);
    }

    const tarballUrl = versionToInstall.tarballUrl;

    const fileName = path.basename(tarballUrl);
    const packageFilePath = path.join(getAppsRootDir(app.source), fileName);

    return {
        tarballUrl,
        packageFilePath,
        versionToInstall,
    };
};

const download = async (app: AppSpec, version?: string) => {
    const { tarballUrl, packageFilePath, versionToInstall } =
        determineDownloadParams(app, version);

    appInstallProgress.reportAppInstallStart(app, [
        downloadFractionName,
        ...sandboxFractionNames(versionToInstall),
    ]);

    const controller = new AbortController();
    let pendingWork: Promise<unknown>[] = [];
    try {
        const downloadApp = downloadToFile(tarballUrl, packageFilePath, {
            app,
            signal: controller.signal,
        }).catch(handleDownloadError);

        const preparedNrfutilSandboxes = assertPreparedNrfutilModules(
            app,
            controller,
            versionToInstall,
        ).map(sandboxPromise => sandboxPromise.catch(handleSandboxError));

        pendingWork = [downloadApp, ...preparedNrfutilSandboxes];

        await Promise.all(pendingWork);
    } catch (error) {
        controller.abort();
        await Promise.allSettled(pendingWork); // Wait for remaining work and ignore further errors

        throw error;
    }

    await verifyShasum(packageFilePath, versionToInstall.shasum);

    return {
        packageFilePath,
        checksum: versionToInstall.shasum,
        publishTimestamp: versionToInstall.publishTimestamp,
    };
};

const addInstallMetaData = (
    app: AppSpec,
    appPath: string,
    checksum?: string,
    publishTimestamp?: string,
) => {
    writeAppInfo(
        {
            ...readAppInfo(app),
            installed: { path: appPath, shasum: checksum, publishTimestamp },
        },
        getSource(app.source)!, // eslint-disable-line @typescript-eslint/no-non-null-assertion
    );
};

export const installDownloadableApp = async (
    app: DownloadableApp,
    version?: string,
): Promise<InstallDownloadableAppResult> => {
    try {
        const { packageFilePath, checksum, publishTimestamp } = await download(
            app,
            version,
        );

        if (isInstalled(app)) {
            await removeDownloadableApp(app);
        }

        await installDownloadedApp(
            app,
            packageFilePath,
            checksum,
            publishTimestamp,
        );

        const installedApp = addInstalledAppData(
            // @ts-expect-error -- Because the property `installed` was added above it must be there, I just do not know yet how to convince TypeScript of that
            addDownloadAppData(app.source)(readAppInfo(app)),
        );

        appInstallProgress.reportAppInstallSuccess(installedApp);

        return successfulDownloadableAppInstall(installedApp);
    } catch (error) {
        return error instanceof InstallDownloadableAppError
            ? failedDownloadableAppInstall(
                  error.message,
                  describeError(error.cause),
              )
            : failedDownloadableAppInstall(
                  'Unexpected error.',
                  describeError(error),
              );
    }
};

// Wrapper around `installDownloadableApp` for the old IPC call, which is
// still used by other apps. It returns the installed app or rejects.
export const installDownloadableAppLegacy = async (
    app: DownloadableApp,
    version?: string,
) => {
    const result = await installDownloadableApp(app, version);

    if (result.type === 'failure') {
        throw new Error(`${result.message}\n${result.details}`);
    }

    return result.app;
};

export const installDownloadedApp = async (
    app: AppSpec,
    packageFilePath: string,
    checksum: string | undefined,
    publishTimestamp?: string,
    doDelete = true,
) => {
    try {
        const appPath = installedAppPath(app);
        await extractNpmPackage(app.name, packageFilePath, appPath);
        if (doDelete) {
            deleteFile(packageFilePath);
        }

        addInstallMetaData(app, appPath, checksum, publishTimestamp);
    } catch (error) {
        throw new InstallDownloadableAppError(
            'Failed to install the downloaded app.',
            error,
        );
    }
};
