import { useEffect, useRef, useState } from "react";
import { getEventsUrl } from "../services/taskApi";
import type { Task } from "../types/task";

export type BoardEventType =
    | "task-created"
    | "task-updated"
    | "task-deleted";

export interface BoardEvent {
    eventId: number;
    type: BoardEventType;
    task?: Task;
    taskId?: string;
    sourceClientId?: string | null;
    emittedAt: string;
}

export type ConnectionStatus =
    | "connecting"
    | "connected"
    | "reconnecting"
    | "disconnected";

type EventHandler = (event: BoardEvent) => void;

export function useBoardEvents(onEvent: EventHandler) {
    const callbackRef = useRef(onEvent);
    const hasConnectedRef = useRef(false);

    const [connectionStatus, setConnectionStatus] =
        useState<ConnectionStatus>("connecting");

    // Keep the callback current without reconnecting EventSource.
    useEffect(() => {
        callbackRef.current = onEvent;
    }, [onEvent]);

    useEffect(() => {
        const eventSource = new EventSource(getEventsUrl());

        eventSource.onopen = () => {
            hasConnectedRef.current = true;
            setConnectionStatus("connected");
        };

        eventSource.onerror = () => {
            if (eventSource.readyState === EventSource.CLOSED) {
                setConnectionStatus("disconnected");
            } else {
                setConnectionStatus(
                    hasConnectedRef.current ? "reconnecting" : "connecting"
                );
            }
        };

        const handleBoardEvent = (event: Event) => {
            try {
                const message = event as MessageEvent<string>;
                const boardEvent = JSON.parse(message.data) as BoardEvent;

                callbackRef.current(boardEvent);
            } catch (error) {
                console.error("Failed to process board event:", error);
            }
        };

        eventSource.addEventListener("board-event", handleBoardEvent);

        return () => {
            eventSource.removeEventListener("board-event", handleBoardEvent);
            eventSource.close();
        };
    }, []);

    return { connectionStatus };
}