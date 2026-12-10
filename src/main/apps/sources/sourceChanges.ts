/*
 * Copyright (c) 2023 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { type SourceJson } from '@nordicsemiconductor/pc-nrfconnect-shared/main';
import fs from 'node:fs/promises';

import {
    type Source,
    type SourceName,
    type SourceUrl,
    validateSourceName,
} from '../../../common/sources';
import { type AddSourceResult } from '../../../ipc/sources';
import { getAppsRootDir } from '../../config';
import describeError from '../../describeError';
import { addDownloadAppData } from '../app';
import { downloadAppInfos } from '../apps';
import { downloadSourceJson, writeSourceJson } from './sourceJson';
import {
    addToSourceList,
    getSource,
    initialise,
    removeFromSourceList,
} from './sources';

const downloadSource = async (
    url: SourceUrl,
): Promise<{ source: Source; sourceJson: SourceJson }> => {
    const sourceJson = await downloadSourceJson(url);
    const source: Source = { name: sourceJson.name, url };

    return { source, sourceJson };
};

export const addSource = async (url: SourceUrl): Promise<AddSourceResult> => {
    let downloadResult;
    try {
        downloadResult = await downloadSource(url);
    } catch (error) {
        return {
            type: 'error',
            errorType: 'Unable to retrieve source.json',
            message: describeError(error),
        };
    }
    const { source, sourceJson } = downloadResult;

    const validateSource = validateSourceName(source.name);
    if (validateSource.isStandard)
        return {
            type: 'error',
            errorType: 'Standard sources cannot be overwritten',
        };
    if (validateSource.invalidReason) {
        return {
            type: 'error',
            errorType: 'Source has invalid name elements',
            invalidReason: validateSource.invalidReason,
        };
    }

    const existingSource = getSource(source.name);
    if (existingSource != null) {
        return {
            type: 'error',
            errorType: 'Source already exists',
            existingSource,
        };
    }

    initialise(source);
    writeSourceJson(source, sourceJson);

    addToSourceList(source);

    const apps = (await downloadAppInfos(source)).map(
        addDownloadAppData(source.name),
    );

    return { type: 'success', source, apps };
};

const removeSourceDirectory = (sourceName: SourceName) =>
    fs.rm(getAppsRootDir(sourceName), { recursive: true, force: true });

export const removeSource = async (sourceName?: SourceName) => {
    if (sourceName && validateSourceName(sourceName).invalidReason) {
        await removeSourceDirectory(sourceName);

        removeFromSourceList(sourceName);
    }
};
