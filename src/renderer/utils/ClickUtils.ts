import * as PIXI from "pixi.js";

export const RemoveClickListener = (container: PIXI.DisplayObject): void => {
    container.removeAllListeners('mouseup');
    container.removeAllListeners('touchend');
    container.removeAllListeners('touchendoutside');
    container.removeAllListeners('mouseupoutside');
    container.removeAllListeners('mousedown');
    container.removeAllListeners('touchstart');
};

export const AttachClickListener = (
    container: PIXI.DisplayObject,
    pressCallback?: () => void,
    longPressCallback?: () => void
): void => {
    container.interactive = true;
    container.interactiveChildren = true;

    if (pressCallback) (container as any).pressCallback = pressCallback;
    if (longPressCallback) (container as any).longPressCallback = longPressCallback;

    let longPressTimer: any = null;
    const LONG_PRESS_DURATION = 500;
    const MAX_DRAG_DISTANCE = 20;

    let longPressFired = false;
    let startPos: { x: number; y: number } | null = null;

    const getPointerPos = (event: any) => {
        if (event.data && event.data.global) return { x: event.data.global.x, y: event.data.global.y };
        if (event.global) return { x: event.global.x, y: event.global.y };
        return null;
    }

    const onPointerDown = (event: any) => {
        longPressFired = false;
        startPos = getPointerPos(event);
        longPressTimer = setTimeout(() => {
            longPressFired = true;
            if ((container as any).longPressCallback) {
                (container as any).longPressCallback(event);
            }
        }, LONG_PRESS_DURATION);

        container.on('mouseup', onPointerUp);
        container.on('touchend', onPointerUp);
        container.on('touchendoutside', onPointerUp);
        container.on('mouseupoutside', onPointerUp);
    };

    const onPointerUp = (event: any) => {
        clearTimeout(longPressTimer);
        longPressTimer = null;

        let isDrag = false;
        const endPos = getPointerPos(event);
        if (startPos && endPos) {
            const dx = endPos.x - startPos.x;
            const dy = endPos.y - startPos.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > MAX_DRAG_DISTANCE) isDrag = true;
        }
        startPos = null;

        if (!longPressFired && !isDrag) {
            if ((container as any).pressCallback) {
                (container as any).pressCallback(event);
            }
        }

        container.off('mouseup', onPointerUp);
        container.off('touchend', onPointerUp);
        container.off('touchendoutside', onPointerUp);
        container.off('mouseupoutside', onPointerUp);
    };

    container.on('mousedown', onPointerDown);
    container.on('touchstart', onPointerDown);
};