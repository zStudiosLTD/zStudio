import { DebugUtils } from "./../DebugUtils";

export class AssetProps {
    private _x: number = 0;
    private _y: number = 0;
    private _rotation: number = 0;
    private _scaleX: number = 1;
    private _scaleY: number = 1;
    private _alpha: number = 1;
    private _pivotX: number = 0;
    private _pivotY: number = 0;
    private _endFrame: number = 0;
    private _startFrame: number = 0;
    private _easing: string = 'none';
    private _skewX: number = 0;
    private _skewY: number = 0;
    /** True if skewX/skewY were explicitly set from file data (vs inferred as "no skew"). */
    private _hasExplicitSkew: boolean = false;

    public get x(): number {
        return this._x;
    }

    public set x(value: number) {
        this._x = value;
    }

    public get y(): number {
        return this._y;
    }

    public set y(value: number) {
        this._y = value;
    }

    public get rotation(): number {
        return this._rotation;
    }

    public set rotation(value: number) {
        this._rotation = value;
    }

    public get scaleX(): number {
        return this._scaleX;
    }

    public set scaleX(value: number) {
        this._scaleX = value;
    }

    public get scaleY(): number {
        return this._scaleY;
    }

    public set scaleY(value: number) {
        this._scaleY = value;
    }

    public get alpha(): number {
        return this._alpha;
    }

    public set alpha(value: number) {
        this._alpha = value;
    }

    public get pivotX(): number {
        return this._pivotX;
    }

    public set pivotX(value: number) {
        if(value == 0){
            let a = 1;
        }
        this._pivotX = value;
    }

    public get pivotY(): number {
        return this._pivotY;
    }

    public set pivotY(value: number) {
        this._pivotY = value;
    }

    public get endFrame(): number {
        return this._endFrame;
    }

    public set endFrame(value: number) {
        this._endFrame = value;
    }

    public get startFrame(): number {
        return this._startFrame;
    }

    public set startFrame(value: number) {
        this._startFrame = value;
    }

    public get easing(): string {
        return this._easing;
    }

    public set easing(value: string) {
        this._easing = value;
    }

    public get skewX(): number {
        return this._skewX;
    }

    public set skewX(value: number) {
        this._skewX = value;
        if (value != 0) {
            this._hasExplicitSkew = true;
        }
    }

    public get skewY(): number {
        return this._skewY;
    }

    public set skewY(value: number) {
        this._skewY = value;
        if (value != 0) {
            this._hasExplicitSkew = true;
        }
    }

    public get hasExplicitSkew(): boolean {
        return this._hasExplicitSkew;
    }

    public set hasExplicitSkew(value: boolean) {
        this._hasExplicitSkew = value;
    }
}

export class TimeLineAsset {


    public frames: Map<number, AssetProps> = new Map<number, AssetProps>();
    constructor() {

    }

    public duplicateFramesObject(): Map<number, AssetProps> {
        let newFrames: Map<number, AssetProps> = new Map<number, AssetProps>();
        this.frames.forEach((value: AssetProps, key: number) => {
            let newAssetProps: AssetProps = new AssetProps();
            newAssetProps.x = value.x;
            newAssetProps.y = value.y;
            newAssetProps.rotation = value.rotation;
            newAssetProps.scaleX = value.scaleX;
            newAssetProps.scaleY = value.scaleY;
            newAssetProps.alpha = value.alpha;
            newAssetProps.pivotX = value.pivotX;
            newAssetProps.pivotY = value.pivotY;
            newAssetProps.endFrame = value.endFrame;
            newAssetProps.startFrame = value.startFrame;
            newAssetProps.easing = value.easing;
            newAssetProps.skewX = value.skewX;
            newAssetProps.skewY = value.skewY;
            newAssetProps.hasExplicitSkew = value.hasExplicitSkew;
            newFrames.set(key, newAssetProps);
        });
        return newFrames;
    }

    restoreFramesObject(obj: Map<number, AssetProps>) {
        this.frames = obj;
    }

    getNextKeyFrame(currentFrame: number): AssetProps | undefined {
        let allFrames: Map<number, AssetProps> = this.getAllFrames();
        const sortedEntries = [...allFrames.entries()].sort(([a], [b]) => a - b);
        let nextAssetProps: AssetProps | undefined = undefined;
        for (let i = currentFrame; i <= sortedEntries[sortedEntries.length - 1][0]; i++) {
            nextAssetProps = this.getFrame(i);
            if (nextAssetProps) {
                break;
            }
        }
        return nextAssetProps;
    }

    getPrevKeyFrame(currentFrame: number): AssetProps | undefined {
        let prevAssetProps: AssetProps | undefined = undefined;
        for (let i = currentFrame; i >= 0; i--) {
            prevAssetProps = this.getFrame(i);
            if (prevAssetProps) {
                break;
            }
        }
        return prevAssetProps;
    }

    /**
     * Timeline "Add Key Frame": inserts a keyframe at `currentFrame` with the given transform,
     * splitting the segment it falls in. Returns undefined when there is no earlier keyframe.
     */
    public insertKeyFrame(
        currentFrame: number,
        t: { x: number; y: number; rotation: number; scaleX: number; scaleY: number; alpha: number; pivotX: number; pivotY: number; skewX: number; skewY: number }
    ): AssetProps | undefined {
        let prevKeyFrame: AssetProps | undefined = this.getPrevKeyFrame(currentFrame);
        if (!prevKeyFrame) {
            return undefined;
        }
        let nextEndFrame = -1;
        if (currentFrame < prevKeyFrame.endFrame) {
            nextEndFrame = prevKeyFrame.endFrame;
        }
        //this makes sure that the keyframe before me reaches up to me
        prevKeyFrame.endFrame = currentFrame - 1;
        // Inherit easing: if the previous keyframe has no easing set, look at
        // the keyframe before it (the start of the tween that ends at prevKeyFrame)
        // so that easing set on a prior range propagates forward.
        let effectiveEasing = prevKeyFrame.easing;
        if (effectiveEasing === 'none') {
            const prePrev = this.getPrevKeyFrame(prevKeyFrame.startFrame - 1);
            if (prePrev) {
                prevKeyFrame.easing = prePrev.easing;
            }
        }
        let newKeyFrame: AssetProps = this.setKeyFrame(
            currentFrame, t.x, t.y, t.rotation, t.scaleX, t.scaleY, t.alpha, t.pivotX, t.pivotY,
            effectiveEasing, -1, t.skewX, t.skewY
        ); //need to see if i have a keyframe after me, if so, move it to the next frame
        if (nextEndFrame != -1) {
            newKeyFrame.endFrame = nextEndFrame;
        }
        const sortedEntries = [...this.frames.entries()].sort(([a], [b]) => b - a);
        // Creating a new sorted Map
        const sortedMap = new Map(sortedEntries);
        sortedMap.forEach((_value: AssetProps, key: number) => {
            //if the key is greater than the current frame, move the keyframe to the next frame
            if (key > currentFrame && this.getFrame(key)) {
                newKeyFrame.endFrame = key - 1;
            }
        });
        this.setFrames(sortedMap);
        return newKeyFrame;
    }

    public setFrames(frames: Map<number, AssetProps>) {
        this.frames = frames;
    }

    public getFrame(currentFrame: number): AssetProps | undefined {
        return this.frames.get(currentFrame);
    }


    deleteFrame(currentFrame: number) {
        this.frames.delete(currentFrame);
    }

    getAllFrames(): Map<number, AssetProps> {
        return this.frames;
    }


    public setKeyFrame(
        _frame: number,
        x: number,
        y: number,
        rotation: number,
        scaleX: number,
        scaleY: number,
        alpha: number,
        pivotX: number,
        pivotY: number,
        easing: string,
        endFrame: number = -1,
        skewX: number = 0,
        skewY: number = 0
    ): AssetProps {
        DebugUtils.log("setKeyFrame", _frame, x, y, rotation, scaleX, scaleY, alpha, pivotX, pivotY);
        let _assetProps: AssetProps = new AssetProps();
        _assetProps.x = x;
        _assetProps.y = y;
        _assetProps.rotation = rotation;
        _assetProps.scaleX = scaleX;
        _assetProps.scaleY = scaleY;
        _assetProps.alpha = alpha;
        _assetProps.pivotX = pivotX;
        _assetProps.pivotY = pivotY;
        _assetProps.startFrame = _frame;
        _assetProps.endFrame = _frame;
        _assetProps.easing = easing;
        _assetProps.skewX = skewX;
        _assetProps.skewY = skewY;
        if (endFrame != -1) {
            _assetProps.endFrame = endFrame;
        }
        this.frames.set(_frame, _assetProps);
        return _assetProps;
    }

    public setEasing(_frame: number, easing: string) {
        let _assetProps: AssetProps | undefined = this.frames.get(_frame);
        if (_assetProps) {
            _assetProps.easing = easing;
            this.frames.set(_frame, _assetProps);
        }
    }

    public setEndFrame(_frame: number, endFrame: number) {
        let _assetProps: AssetProps | undefined = this.frames.get(_frame);
        if (_assetProps) {
            _assetProps.endFrame = endFrame;
            this.frames.set(_frame, _assetProps);
        }
    }

    public setFrameProps(
        _frame: number,
        x: number,
        y: number,
        rotation: number,
        scaleX: number,
        scaleY: number,
        alpha: number,
        pivotX: number,
        pivotY: number,
        skewX: number = 0,
        skewY: number = 0
    ) {
        for (let i: number = _frame; i >= 0; i--) {
            let _assetProps: AssetProps | undefined = this.frames.get(i);
            if (_assetProps) {
                        
                
                //DebugUtils.log("setFrameProps", _frame, i,x, y, rotation, scaleX, scaleY, alpha, pivotX,pivotY);

                _assetProps.x = x;
                _assetProps.y = y;
                _assetProps.rotation = rotation;
                _assetProps.scaleX = scaleX;
                _assetProps.scaleY = scaleY;
                _assetProps.alpha = alpha;
                _assetProps.pivotX = pivotX;
                _assetProps.pivotY = pivotY;
                _assetProps.skewX = skewX;
                _assetProps.skewY = skewY;
                break;
            }
        }
    }
}