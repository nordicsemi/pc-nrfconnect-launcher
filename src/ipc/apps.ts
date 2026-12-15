/*
 * Copyright (c) 2022 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import {
    type App,
    type AppSpec,
    channel as sharedChannel,
    type DownloadableApp,
    forRenderer as forRendererFromShared,
    type GetDownloadableAppsResult as SharedGetDownloadableAppsResult,
    inMain as inMainFromShared,
    type InstalledDownloadableApp,
    isDownloadable,
    isInstalled,
    isUpdatable,
    isWithdrawn,
    type LaunchableApp,
    type LocalApp,
    type UninstalledDownloadableApp,
    type WithdrawnApp,
} from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/apps';
import {
    handle,
    invoke,
} from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/infrastructure/rendererToMain';

import type { SourceWithError } from '../common/sources';

export {
    isDownloadable,
    isInstalled,
    isUpdatable,
    isWithdrawn,
    type App,
    type AppSpec,
    type DownloadableApp,
    type InstalledDownloadableApp,
    type LaunchableApp,
    type LocalApp,
    type UninstalledDownloadableApp,
    type WithdrawnApp,
};

export interface AppWithError extends AppSpec {
    reason: unknown;
    path: string;
}

const quickStartAppName = 'pc-nrfconnect-quickstart';

export const isQuickStartApp = (app: App) => app.name === quickStartAppName;

type AppWithFixedSize = LaunchableApp &
    Required<Pick<LaunchableApp, 'fixedSize'>>;
export const hasFixedSize = (app: App): app is AppWithFixedSize =>
    isInstalled(app) && app.fixedSize != null;

const channel = {
    downloadLatestAppInfos: 'apps:download-latest-app-infos',
    checkForAppsUpdate: 'apps:check-for-app-updates',
    getLocalApps: 'apps:get-local-apps',
    installLocalApp: 'apps:install-local-app',
    removeLocalApp: 'apps:remove-local-app',
    removeDownloadableApp: 'apps:remove-downloadable-app',
    installDownloadableAppWithResult:
        'apps:install-downloadable-app-with-result',
};

// downloadLatestAppInfos
type DownloadLatestAppInfos = () => GetDownloadableAppsResult;

const downloadLatestAppInfos = invoke<DownloadLatestAppInfos>(
    channel.downloadLatestAppInfos,
);
const registerDownloadLatestAppInfos = handle<DownloadLatestAppInfos>(
    channel.downloadLatestAppInfos,
);

// checkForAppsUpdate
type CheckForAppsUpdate = (
    apps: InstalledDownloadableApp[],
) => Omit<GetDownloadableAppsResult, 'sourcesWithErrors'>;

const checkForAppsUpdate = invoke<CheckForAppsUpdate>(
    channel.checkForAppsUpdate,
);
const registerCheckForAppsUpdate = handle<CheckForAppsUpdate>(
    channel.checkForAppsUpdate,
);

// getLocalApps

type GetLocalApps = () => LocalApp[];

const getLocalApps = invoke<GetLocalApps>(channel.getLocalApps);
const registerGetLocalApps = handle<GetLocalApps>(channel.getLocalApps);

// installLocalApp

export const successfulInstall = (app: LocalApp) =>
    ({
        type: 'success',
        app,
    }) as const;

export const failureReadingFile = (errorMessage: string, error?: unknown) =>
    ({
        type: 'failure',
        errorType: 'error reading file',
        errorMessage,
        error,
    }) as const;

export const appExists = (appName: string, appPath: string) =>
    ({
        type: 'failure',
        errorType: 'error because app exists',
        appName,
        appPath,
    }) as const;

export type InstallResult =
    | ReturnType<typeof successfulInstall>
    | ReturnType<typeof failureReadingFile>
    | ReturnType<typeof appExists>;

type InstallLocalApp = (path: string) => InstallResult;

const installLocalApp = invoke<InstallLocalApp>(channel.installLocalApp);
const registerInstallLocalApp = handle<InstallLocalApp>(
    channel.installLocalApp,
);

// removeLocalApp
type RemoveLocalApp = (appName: string) => void;

const removeLocalApp = invoke<RemoveLocalApp>(channel.removeLocalApp);
const registerRemoveLocalApp = handle<RemoveLocalApp>(channel.removeLocalApp);

// removeDownloadableApp
type RemoveDownloadableApp = (app: AppSpec) => void;

const removeDownloadableApp = invoke<RemoveDownloadableApp>(
    channel.removeDownloadableApp,
);
const registerRemoveDownloadableApp = handle<RemoveDownloadableApp>(
    channel.removeDownloadableApp,
);

// installDownloadableAppWithResult
export type SuccessfulDownloadableAppInstall = ReturnType<
    typeof successfulDownloadableAppInstall
>;
export const successfulDownloadableAppInstall = (
    app: InstalledDownloadableApp | WithdrawnApp,
) =>
    ({
        type: 'success',
        app,
    }) as const;

export type FailedDownloadableAppInstall = ReturnType<
    typeof failedDownloadableAppInstall
>;
export const failedDownloadableAppInstall = (
    message: string,
    details: string,
) =>
    ({
        type: 'failure',
        message,
        details,
    }) as const;

export type InstallDownloadableAppResult =
    | SuccessfulDownloadableAppInstall
    | FailedDownloadableAppInstall;

type InstallDownloadableAppWithResult = (
    app: DownloadableApp,
    version?: string,
) => InstallDownloadableAppResult;

const installDownloadableAppWithResult =
    invoke<InstallDownloadableAppWithResult>(
        channel.installDownloadableAppWithResult,
    );
const registerInstallDownloadableAppWithResult =
    handle<InstallDownloadableAppWithResult>(
        channel.installDownloadableAppWithResult,
    );

// getDownloadableApps
type GetDownloadableAppsResult = SharedGetDownloadableAppsResult & {
    appsWithErrors: AppWithError[];
    sourcesWithErrors: SourceWithError[];
};

type GetDownloadableApps = () => GetDownloadableAppsResult;

const getDownloadableApps = invoke<GetDownloadableApps>(
    sharedChannel.getDownloadableApps,
);
const registerGetDownloadableApps = handle<GetDownloadableApps>(
    sharedChannel.getDownloadableApps,
);

export const forRenderer = {
    ...forRendererFromShared,
    registerDownloadLatestAppInfos,
    registerCheckForAppsUpdate,
    registerGetDownloadableApps,
    registerGetLocalApps,
    registerInstallDownloadableAppWithResult,
    registerInstallLocalApp,
    registerRemoveDownloadableApp,
    registerRemoveLocalApp,
};

export const inMain = {
    ...inMainFromShared,
    downloadLatestAppInfos,
    checkForAppsUpdate,
    getDownloadableApps,
    getLocalApps,
    installDownloadableAppWithResult,
    installLocalApp,
    removeDownloadableApp,
    removeLocalApp,
};
