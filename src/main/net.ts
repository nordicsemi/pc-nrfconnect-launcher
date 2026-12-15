/*
 * Copyright (c) 2015 Nordic Semiconductor ASA
 *
 * SPDX-License-Identifier: LicenseRef-Nordic-4-Clause
 */

import { net, session } from 'electron';
import fs from 'node:fs/promises';
import { z } from 'zod';

import {
    artifactoryPingUrl,
    artifactoryTokenInformationUrl,
    determineDownloadUrl,
    needsAuthentication,
} from '../common/artifactoryUrl';
import { getUseChineseAppServer } from '../common/persistedStore';
import { inRenderer as appInstallProgress } from '../ipc/appInstallProgress';
import type { AppSpec } from '../ipc/apps';
import { type TokenInformation } from '../ipc/artifactoryToken';
import { retrieveToken } from './artifactoryTokenStorage';
import describeError from './describeError';
import { handleLoginRequest } from './proxyLogins';

// Sharing electron-updater's session, so that proxy credentials (if required) only have to be sent once.
// It would be better to use autoUpdater.netSession, but I found no way to use that without breaking the tests.
export const sharedSession = () => session.fromPartition('electron-updater');

export const downloadFractionName = 'download app';
const reportInstallProgress = (
    app: AppSpec,
    progress: number,
    totalInstallSize: number,
) => {
    appInstallProgress.reportAppInstallProgress({
        app,
        progressFraction: Math.floor((progress / totalInstallSize) * 100),
        fractionName: downloadFractionName,
    });
};

const determineBearer = (url: string) => {
    if (!needsAuthentication(url)) return;

    const tokenResult = retrieveToken();
    return tokenResult.type === 'Success' ? tokenResult.token : undefined;
};

export type NetErrorPhase =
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

export class NetError extends Error {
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

type DownloadOptions = {
    app?: AppSpec;
    bearer?: string;
    signal?: AbortSignal;
};

const withProgressReported = (
    response: Response,
    app: AppSpec,
    totalSize: number,
) => {
    let progress = 0;
    const progressStream = new TransformStream({
        transform(chunk, controller) {
            progress += chunk.byteLength;

            if (totalSize != null)
                reportInstallProgress(app, progress, totalSize);

            controller.enqueue(chunk);
        },
    });
    const stream = response.body?.pipeThrough(progressStream);

    return new Response(stream);
};

const request = async (
    url: string,
    { bearer, app, signal }: DownloadOptions = {},
) => {
    await ensureNetworkIsInitialised(signal);

    const effectiveUrl = determineDownloadUrl(url, getUseChineseAppServer());
    if (signal?.aborted) throw new Error('Request was aborted');

    let response: Response;
    try {
        const effectiveBearer = bearer ?? determineBearer(effectiveUrl);

        response = await sharedSession().fetch(effectiveUrl, {
            headers: {
                pragma: 'no-cache',
                range: 'bytes=0-',
                ...(effectiveBearer != null
                    ? { authorization: `Bearer ${effectiveBearer}` }
                    : {}),
            },
            signal,
        });
    } catch (error) {
        throw new NetError('connecting', effectiveUrl, { cause: error });
    }

    if (!response.ok) {
        throw new NetError('http-status', effectiveUrl, {
            statusCode: response.status,
        });
    }

    const contentLength = response.headers.get('content-length');
    const totalSize = contentLength != null ? Number(contentLength) : null;
    if (contentLength == null)
        console.warn(`Unexpectedly no content-length for ${effectiveUrl}`);

    const effectiveResponse =
        app == null || totalSize == null
            ? response
            : withProgressReported(response, app, totalSize);

    return { response: effectiveResponse, effectiveUrl };
};

export const downloadToJson = async <T>(
    url: string,
    options?: DownloadOptions,
) => <T>(await request(url, options)).response.json();

export const downloadToFile = async (
    url: string,
    filePath: string,
    options?: DownloadOptions,
) => {
    const { response, effectiveUrl } = await request(url, options);

    let buffer;
    try {
        buffer = Buffer.from(await response.arrayBuffer());
    } catch (error) {
        throw new NetError('reading-response', effectiveUrl, { cause: error });
    }

    try {
        await fs.writeFile(filePath, buffer);
    } catch (error) {
        throw new NetError('writing-file', effectiveUrl, { cause: error });
    }
};

const tokenInformationSchema = z.object({
    token_id: z.string(),
    expiry: z.number().optional().describe('In seconds since epoch'),
    description: z.string().optional(),
});

export const getArtifactoryTokenInformation = async (token: string) =>
    tokenInformationSchema.parse(
        await downloadToJson<TokenInformation>(artifactoryTokenInformationUrl, {
            bearer: token,
        }),
    );

let networkIsInitialised = false;
const ensureNetworkIsInitialised = async (signal?: AbortSignal) => {
    if (networkIsInitialised) return;

    try {
        await doNetworkRequestToCheckForProxyAuthentication(signal);
    } catch (error) {
        throw new NetError('initializing-network', artifactoryPingUrl, {
            cause: error,
        });
    }
    networkIsInitialised = true;
};

/* As described in https://github.com/electron/electron/issues/44249 the login
   event is not always emitted correctly to the electron app when using the
   fetch API. So we first do a request to a known location and if that
   requires a proxy login, request that from the user */
const doNetworkRequestToCheckForProxyAuthentication = (signal?: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
        const req = net.request({
            url: artifactoryPingUrl,
            session: sharedSession(),
        });
        signal?.addEventListener('abort', () => req.abort());
        req.setHeader('pragma', 'no-cache');

        req.on('response', res => {
            res.on('end', resolve);
            res.on('data', () => {
                /* do nothing, handler is only needed to consume all data */
            });
            res.on('error', reject);
        });
        req.on('login', handleLoginRequest);
        req.on('error', reject);

        req.end();
    });
