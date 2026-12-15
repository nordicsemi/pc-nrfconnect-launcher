/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import {
    isVisible as isErrorDialogVisible,
    messages as errorDialogMessages,
} from '@nordicsemiconductor/pc-nrfconnect-shared/src/ErrorDialog/errorDialogSlice';
import { type RootState as SharedRootState } from '@nordicsemiconductor/pc-nrfconnect-shared/src/store';

import {
    failedDownloadableAppInstall,
    inMain as appsInMain,
} from '../../../ipc/apps';
import { createUninstalledTestApp } from '../../../test/testFixtures';
import { preparedStore } from '../../../test/testrenderer';
import { type RootState } from '../../store';
import { installDownloadableApp, updateDownloadableApp } from './appsEffects';
import { addDownloadableApps, getAllApps, isInProgress } from './appsSlice';

jest.mock('../../../common/persistedStore', () => ({
    ...jest.requireActual('../../../common/persistedStore'),
    setAutoUpdateEnabled: jest.fn(),
}));

jest.mock('../../../ipc/apps', () => ({
    ...jest.requireActual('../../../ipc/apps'),
    inMain: { installDownloadableAppWithResult: jest.fn() },
}));

const installDownloadableAppInMain =
    appsInMain.installDownloadableAppWithResult as jest.Mock;

const app = createUninstalledTestApp('failing-app');

describe('installing a downloadable app which fails', () => {
    let store: ReturnType<typeof preparedStore>;

    const state = () => store.getState() as SharedRootState & RootState;

    beforeEach(() => {
        installDownloadableAppInMain.mockResolvedValue(
            failedDownloadableAppInstall(
                'Unable to connect to Nordic Semiconductor’s server',
                'Error: Download failed',
            ),
        );

        store = preparedStore([addDownloadableApps([app])]);
    });

    it('resets the progress and shows an error dialog', async () => {
        await store.dispatch(installDownloadableApp(app));

        expect(isInProgress(getAllApps(state())[0])).toBe(false);
        expect(isErrorDialogVisible(state())).toBe(true);
    });

    it('shows the short message and the technical details', async () => {
        await store.dispatch(installDownloadableApp(app));

        expect(errorDialogMessages(state())).toEqual([
            {
                message:
                    'Unable to install app: Unable to connect to Nordic Semiconductor’s server',
                detail: 'Error: Download failed',
            },
        ]);
    });

    it('handles an unexpected rejection like a failed install', async () => {
        installDownloadableAppInMain.mockRejectedValue(
            new Error('Error invoking remote method: Error: Boom'),
        );

        await store.dispatch(installDownloadableApp(app));

        expect(isInProgress(getAllApps(state())[0])).toBe(false);
        expect(isErrorDialogVisible(state())).toBe(true);
    });

    it('rethrows instead of showing a dialog if requested', async () => {
        await expect(
            store.dispatch(updateDownloadableApp(app, false)),
        ).rejects.toThrow('Download failed');

        expect(isInProgress(getAllApps(state())[0])).toBe(false);
        expect(isErrorDialogVisible(state())).toBe(false);
    });
});
