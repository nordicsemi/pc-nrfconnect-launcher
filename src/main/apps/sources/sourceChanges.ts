/*
 * Copyright (c) 2023 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { type SourceJson } from '@nordicsemiconductor/pc-nrfconnect-shared/main';
import fs from 'node:fs/promises';

import {
    allStandardSourceNames,
    type Source,
    type SourceName,
    type SourceUrl,
} from '../../../common/sources';
import { type AddSourceResult } from '../../../ipc/sources';
import { getAppsRootDir } from '../../config';
import describeError from '../../describeError';
import { logger } from '../../log';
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

    const validation = validateSourceName(source.name);
    if (validation.isStandard)
        return {
            type: 'error',
            errorType: 'Standard sources cannot be added',
        };

    if (validation.invalidReason) {
        logger.warn(`Source has invalid name: ${validation.invalidReason}`);
        return {
            type: 'error',
            errorType: 'Source has invalid name',
            invalidReason: validation.invalidReason,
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

export type ValidatedSource = {
    name: string;
    invalidReason: string | null;
    isStandard: boolean;
};

export const validateSourceName = (name?: string): ValidatedSource => {
    let invalidReason: string | null = null;
    let isStandard: boolean = false;

    if (!name || name.length === 0) {
        invalidReason = 'Empty or missing name';
        name = '';
    } else if (allStandardSourceNames.includes(name)) {
        invalidReason = 'Uses standard source name';
        isStandard = true;
    } else if (!/^[A-Za-z0-9][A-Za-z0-9._ -]*$/.test(name)) {
        invalidReason = 'Contains illegal name elements';
    }

    return { name, invalidReason, isStandard };
};

const removeSourceDirectory = (sourceName: SourceName) =>
    fs.rm(getAppsRootDir(sourceName), { recursive: true, force: true });

export const removeSource = async (sourceName?: SourceName) => {
    const validatedSource = validateSourceName(sourceName);
    if (!validatedSource.invalidReason) {
        await removeSourceDirectory(validatedSource.name);

        removeFromSourceList(validatedSource.name);
    }
};
