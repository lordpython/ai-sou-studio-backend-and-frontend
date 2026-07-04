/**
 * SSE Client Machine — Supporting machine for production pipeline event streaming.
 *
 * States: disconnected → connecting → connected → reconnecting / polling → disconnected
 *
 * This machine manages the SSE connection lifecycle for real-time production progress.
 * It handles auto-reconnection with exponential backoff and fallback to HTTP polling.
 */

import { setup, assign } from 'xstate';
import type {
    SSEClientContext,
    SSEClientEvent,
} from '@studio/shared/src/machines/types';

export const sseClientMachine = setup({
    types: {
        context: {} as SSEClientContext,
        events: {} as SSEClientEvent,
    },
    guards: {
        canReconnect: ({ context }) =>
            context.reconnectAttempts < context.maxReconnectAttempts,
        reconnectExhausted: ({ context }) =>
            context.reconnectAttempts >= context.maxReconnectAttempts,
        canPoll: ({ context }) =>
            context.pollingAttempts < context.maxPollingAttempts,
        pollExhausted: ({ context }) =>
            context.pollingAttempts >= context.maxPollingAttempts,
    },
    actions: {
        setUrl: assign({
            url: ({ event }) => {
                if (event.type !== 'CONNECT') return '';
                return event.url;
            },
            reconnectAttempts: () => 0,
            pollingAttempts: () => 0,
            lastEventId: () => null,
        }),

        markConnected: assign({
            reconnectAttempts: () => 0,
        }),

        recordEvent: assign({
            lastEventId: ({ event }) => {
                if (event.type !== 'EVENT_RECEIVED') return null;
                return event.eventId ?? null;
            },
        }),

        incrementReconnectAttempt: assign({
            reconnectAttempts: ({ context }) => context.reconnectAttempts + 1,
        }),

        switchToPolling: assign({
            pollingAttempts: () => 0,
        }),

        incrementPollingAttempt: assign({
            pollingAttempts: ({ context }) => context.pollingAttempts + 1,
        }),

        resetClient: assign({
            url: () => '',
            reconnectAttempts: () => 0,
            pollingAttempts: () => 0,
            lastEventId: () => null,
        }),
    },
}).createMachine({
    id: 'sseClient',
    initial: 'disconnected',
    context: {
        url: '',
        reconnectAttempts: 0,
        maxReconnectAttempts: 5,
        pollingAttempts: 0,
        maxPollingAttempts: 30,
        lastEventId: null,
    },
    states: {
        disconnected: {
            on: {
                CONNECT: {
                    target: 'connecting',
                    actions: 'setUrl',
                },
            },
        },
        connecting: {
            on: {
                CONNECTED: {
                    target: 'connected',
                    actions: 'markConnected',
                },
                CONNECTION_ERROR: [
                    {
                        target: 'reconnecting',
                        guard: 'canReconnect',
                        actions: 'incrementReconnectAttempt',
                    },
                    {
                        target: 'disconnected',
                    },
                ],
            },
        },
        connected: {
            on: {
                EVENT_RECEIVED: {
                    target: 'connected',
                    actions: 'recordEvent',
                    reenter: false,
                },
                COMPLETE: {
                    target: 'disconnected',
                },
                DISCONNECTED: [
                    {
                        target: 'reconnecting',
                        guard: 'canReconnect',
                        actions: 'incrementReconnectAttempt',
                    },
                    {
                        target: 'disconnected',
                    },
                ],
                CONNECTION_ERROR: [
                    {
                        target: 'reconnecting',
                        guard: 'canReconnect',
                        actions: 'incrementReconnectAttempt',
                    },
                    {
                        target: 'disconnected',
                    },
                ],
                DISCONNECT: {
                    target: 'disconnected',
                    actions: 'resetClient',
                },
            },
        },
        reconnecting: {
            on: {
                CONNECTED: {
                    target: 'connected',
                    actions: 'markConnected',
                },
                CONNECTION_ERROR: [
                    {
                        target: 'reconnecting',
                        guard: 'canReconnect',
                        actions: 'incrementReconnectAttempt',
                    },
                    {
                        target: 'disconnected',
                    },
                ],
                FALLBACK_TO_POLLING: {
                    target: 'polling',
                    actions: 'switchToPolling',
                },
                DISCONNECT: {
                    target: 'disconnected',
                    actions: 'resetClient',
                },
            },
        },
        polling: {
            on: {
                POLL_SUCCESS: {
                    target: 'polling',
                    actions: 'incrementPollingAttempt',
                    reenter: false,
                },
                POLL_FAILURE: [
                    {
                        target: 'polling',
                        guard: 'canPoll',
                        actions: 'incrementPollingAttempt',
                    },
                    {
                        target: 'disconnected',
                    },
                ],
                CONNECTED: {
                    target: 'connected',
                    actions: 'markConnected',
                },
                COMPLETE: {
                    target: 'disconnected',
                },
                DISCONNECT: {
                    target: 'disconnected',
                    actions: 'resetClient',
                },
            },
        },
    },
});
