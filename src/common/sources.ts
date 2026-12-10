/*
 * Copyright (c) 2025 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import type { UrlString } from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/MetaFiles';
import {
    LOCAL,
    OFFICIAL,
    type SourceName,
} from '@nordicsemiconductor/pc-nrfconnect-shared/ipc/sources';

import { asShortNordicArtifactoryUrl } from './artifactoryUrl';

export { LOCAL, OFFICIAL, type SourceName };

export const allStandardSourceNames: SourceName[] = [OFFICIAL, LOCAL];

export type SourceUrl = UrlString;

export type validatedSource = {
    name: string;
    invalidReason: string | null;
    isOfficial: boolean;
};

export const validateSourceName = (name: string): validatedSource => {
    let invalidReason: string | null = null;
    let isOfficial: boolean = false;

    if (name.length === 0) {
        invalidReason = 'Empty name';
    } else if (name === OFFICIAL) {
        invalidReason = 'Uses official source name';
        isOfficial = true;
    } else if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) {
        invalidReason = 'Contains illegal name elements';
    }

    return { name, invalidReason, isOfficial };
};

export type Source = { name: SourceName; url: SourceUrl };

export type SourceWithError = { source: Source; reason?: string };

const deprecatedSources = [
    'toolchain-manager',
    '3.8-release-test',
    'neutrino-external',
    'neutrino-internal',
    'crasher',
    'internal',
    'experimental',
];

const deprecatedSourceURLs = deprecatedSources.map(
    name =>
        `https://files.nordicsemi.com/artifactory/swtools/internal/ncd/apps/${name}/source.json`,
);

export const isDeprecatedSource = (source: Source) =>
    deprecatedSourceURLs.includes(asShortNordicArtifactoryUrl(source.url));
