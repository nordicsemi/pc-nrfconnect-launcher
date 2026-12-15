/*
 * Copyright (c) 2026 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import describeError from './describeError';

type NetErrorPhase =
    | 'initializing-network'
    | 'connecting'
    | 'http-status'
    | 'reading-response'
    | 'writing-file';

const describePhase = (
    phase: NetErrorPhase,
    url: string,
    statusCode?: number,
) => {
    switch (phase) {
        case 'initializing-network':
            return `Unable to reach ${url} to initialize the network access`;
        case 'connecting':
            return `Unable to connect to ${url}`;
        case 'http-status':
            return `Unable to download ${url}. Got status code ${statusCode}`;
        case 'reading-response':
            return `Error while reading the response from ${url}`;
        case 'writing-file':
            return `Unable to write the download from ${url} to a file`;
    }
};

export default class NetError extends Error {
    constructor(
        readonly phase: NetErrorPhase,
        readonly url: string,
        { cause, statusCode }: { cause?: unknown; statusCode?: number } = {},
    ) {
        const description = describePhase(phase, url, statusCode);
        super(
            cause == null
                ? description
                : `${description}: ${describeError(cause)}`,
            { cause },
        );

        this.name = 'NetError';
    }
}
