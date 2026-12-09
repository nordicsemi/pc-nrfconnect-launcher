/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { isVisible as isErrorDialogVisible } from '@nordicsemiconductor/pc-nrfconnect-shared/src/ErrorDialog/errorDialogSlice';
import { type RootState as SharedRootState } from '@nordicsemiconductor/pc-nrfconnect-shared/src/store';

import { inMain as appsInMain } from '../../../ipc/apps';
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
    inMain: { installDownloadableApp: jest.fn() },
}));

const installDownloadableAppInMain =
    appsInMain.installDownloadableApp as jest.Mock;

const app = createUninstalledTestApp('failing-app');

describe('installing a downloadable app which fails', () => {
    let store: ReturnType<typeof preparedStore>;

    const state = () => store.getState() as SharedRootState & RootState;

    beforeEach(() => {
        installDownloadableAppInMain.mockRejectedValue(
            new Error('Error invoking remote method: Error: Download failed'),
        );

        store = preparedStore([addDownloadableApps([app])]);
    });

    it('resets the progress and shows an error dialog', async () => {
        await store.dispatch(installDownloadableApp(app));

        expect(isInProgress(getAllApps(state())[0])).toBe(false);
        expect(isErrorDialogVisible(state())).toBe(true);
    });

    it('rethrows instead of showing a dialog if requested', async () => {
        await expect(
            store.dispatch(updateDownloadableApp(app, false)),
        ).rejects.toEqual(expect.stringContaining('Download failed'));

        expect(isInProgress(getAllApps(state())[0])).toBe(false);
        expect(isErrorDialogVisible(state())).toBe(false);
    });
});
