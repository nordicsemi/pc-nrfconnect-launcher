/*
 * Copyright (c) 2015 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const downloadFile = require('../scripts/downloadFile');

const SOURCE_URL =
    'https://files.nordicsemi.com/artifactory/swtools/external/ncd/apps/official/source.json';

const BUNDLE_APPS = ['pc-nrfconnect-quickstart'];

const alreadyPreparedSandboxes = new Set();

const bundleNrfutilModule = (module, version, coreVersion) => {
    const key = `${module}-${version}-${coreVersion}`;
    if (alreadyPreparedSandboxes.has(key)) return; // Already bundled

    alreadyPreparedSandboxes.add(key);

    console.log(
        `Bundling nrfutil module ${module} version ${version} and core ${
            coreVersion ?? '(defaulting to 8.1.1)'
        }`,
    );

    const nrfUtilBinary = path.join('resources', 'nrfutil');
    const env = {
        ...process.env,
        NRFUTIL_HOME: path.join(
            'resources',
            'nrfutil-sandboxes',
            ...(process.platform === 'darwin' && process.arch !== 'x64'
                ? [process.arch]
                : []),
            ...(coreVersion != null ? [coreVersion] : []),
            module,
            version,
        ),
    };

    execSync(
        `${nrfUtilBinary} self-upgrade --to-version ${coreVersion ?? '8.1.1'}`,
        { env },
    );
    execSync(`${nrfUtilBinary} install ${module}=${version} --force`, { env });

    console.log(
        `🏁 Bundled nrfutil module ${module} version ${version} and core ${
            coreVersion ?? '(defaulting to 8.1.1)'
        }`,
    );
};

const isAppBundled = appJSONUrl =>
    BUNDLE_APPS.find(app => app === path.parse(appJSONUrl).name);

const parseSourceFile = appUrls =>
    Promise.all(
        appUrls.apps.map(async appJSONUrl => {
            const dstPath = url =>
                path.join('resources', 'prefetched', path.basename(url));

            await downloadFile(appJSONUrl, dstPath(appJSONUrl));
            const appJSON = JSON.parse(fs.readFileSync(dstPath(appJSONUrl)));

            await Promise.all([
                downloadFile(appJSON.iconUrl, dstPath(appJSON.iconUrl)),
                downloadFile(
                    appJSON.releaseNotesUrl,
                    dstPath(appJSON.releaseNotesUrl),
                ),
            ]);

            if (!isAppBundled(appJSONUrl)) return;

            const latestVersion = appJSON.versions[appJSON.latestVersion];

            const appBundlesPath = path.join(
                'resources',
                'prefetched',
                'appBundles',
            );
            fs.mkdirSync(appBundlesPath, { recursive: true });

            const promises = [];
            promises.push(
                downloadFile(
                    latestVersion.tarballUrl,
                    path.join(
                        appBundlesPath,
                        path.basename(latestVersion.tarballUrl),
                    ),
                ),
            );

            if (latestVersion.nrfutilModules) {
                Object.keys(latestVersion.nrfutilModules).forEach(module => {
                    latestVersion.nrfutilModules[module].forEach(version => {
                        bundleNrfutilModule(
                            module,
                            version,
                            latestVersion.nrfutilCore,
                        );
                    });
                });
            }

            await Promise.all(promises);
        }),
    );

exports.default = async () => {
    await downloadFile(
        SOURCE_URL,
        `resources/prefetched/${path.basename(SOURCE_URL)}`,
    );

    const appUrls = JSON.parse(
        fs.readFileSync(`./resources/prefetched/${path.basename(SOURCE_URL)}`),
    );

    await parseSourceFile(appUrls);
};
