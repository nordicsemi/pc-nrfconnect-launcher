/*
 * Copyright (c) 2023 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { type AppVersions } from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/MetaFiles';
import {
    type NrfutilModuleName,
    type NrfutilModuleVersion,
} from '@nordicsemiconductor/pc-nrfconnect-shared/main';
import {
    NrfutilSandbox,
    type Progress,
} from '@nordicsemiconductor/pc-nrfconnect-shared/nrfutil';
import { setNrfutilLogger } from '@nordicsemiconductor/pc-nrfconnect-shared/nrfutil/nrfutilLogger';

import { inRenderer as appInstallProgress } from '../ipc/appInstallProgress';
import { type AppSpec } from '../ipc/apps';
import { getUserDataPath } from './config';
import { logger } from './log';

type AppVersion = AppVersions[number]; // TODO: Export AppVersion in shared and use that direcly
type SandboxSpec = {
    // TODO: Introduce this type in shared and use it in NrfutilSandbox.create
    moduleName: string;
    moduleVersion: string;
    nrfutilCore?: NrfutilModuleVersion;
};

type SandboxesCacheKeyType =
    `${NrfutilModuleName}-${NrfutilModuleVersion}-${NrfutilModuleVersion}`;
const cacheKey = ({ moduleName, moduleVersion, nrfutilCore }: SandboxSpec) =>
    `${moduleName}-${moduleVersion}-${nrfutilCore ?? 'unspecified'}` as const;

type SandboxesCacheType = {
    promisedSandbox?: Promise<NrfutilSandbox>;
    progressCallbacks: ((progress: Progress) => void)[];
    lastProgress?: Progress;
};

const sandboxesCache = new Map<SandboxesCacheKeyType, SandboxesCacheType>();

const cachedSandbox = (app: AppSpec, sandboxSpec: SandboxSpec) => {
    const cached = sandboxesCache.get(cacheKey(sandboxSpec));

    if (cached) {
        const progressCallback = (progress: Progress) => {
            appInstallProgress.reportAppInstallProgress({
                app,
                progressFraction: progress.totalProgressPercentage,
                fractionName: sandboxSpec.moduleName,
            });
        };

        if (cached.lastProgress) {
            progressCallback(cached.lastProgress);
        }

        cached.progressCallbacks.push(progressCallback);
        return cached.promisedSandbox;
    }
};

const preparedSandbox = (
    app: AppSpec,
    controller: AbortController,
    sandboxSpec: SandboxSpec,
) => {
    setNrfutilLogger(logger);

    const key: SandboxesCacheKeyType = cacheKey(sandboxSpec);

    const cached: SandboxesCacheType = {
        progressCallbacks: [
            progress => {
                appInstallProgress.reportAppInstallProgress({
                    app,
                    progressFraction: progress.totalProgressPercentage,
                    fractionName: sandboxSpec.moduleName,
                });
            },
        ],
    };

    sandboxesCache.set(key, cached);

    const promisedSandbox = NrfutilSandbox.create(
        getUserDataPath(),
        sandboxSpec.moduleName,
        sandboxSpec.moduleVersion,
        sandboxSpec.nrfutilCore,
        progress => {
            if (sandboxesCache.has(key)) {
                cached.progressCallbacks.forEach(fn => fn(progress));
                cached.lastProgress = progress;
            }
        },
        controller,
    );

    promisedSandbox.finally(() => sandboxesCache.delete(key));
    cached.promisedSandbox = promisedSandbox;

    return promisedSandbox;
};
export const assertPreparedNrfutilModules = (
    app: AppSpec,
    controller: AbortController,
    appVersion: AppVersion,
) =>
    Object.entries(appVersion.nrfutilModules ?? {}).map(
        ([moduleName, [moduleVersion]]) => {
            const sandboxSpec = {
                moduleName,
                moduleVersion,
                nrfutilCore: appVersion.nrfutilCore,
            };

            return (
                cachedSandbox(app, sandboxSpec) ??
                preparedSandbox(app, controller, sandboxSpec)
            );
        },
    );

export const sandboxFractionNames = (appVersion: AppVersion) =>
    Object.keys(appVersion.nrfutilModules ?? {});
