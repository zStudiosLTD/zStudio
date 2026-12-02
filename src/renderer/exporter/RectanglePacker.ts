import * as PIXI from 'pixi.js';
import { TextureData } from "./TextureData";
export class RectanglePacker {
	public binWidth: number;
	public binHeight: number;
	public freeRectangles: PIXI.Rectangle[];

	constructor(binWidth: number, binHeight: number) {
		this.binWidth = binWidth;
		this.binHeight = binHeight;
		this.freeRectangles = [];
		this.freeRectangles.push(new PIXI.Rectangle(0, 0, this.binWidth, this.binHeight));
	}

	public reset(binWidth: number = -1, binHeight: number = -1): void {
		if (binWidth != -1 && binHeight != -1) {
			this.binWidth = binWidth;
			this.binHeight = binHeight;
		}
		this.freeRectangles = [];
		this.freeRectangles.push(new PIXI.Rectangle(0, 0, this.binWidth, this.binHeight));
	}

	public isContainedIn(a: PIXI.Rectangle, b: PIXI.Rectangle): boolean {
		return a.x >= b.x && a.y >= b.y
			&& a.x + a.width <= b.x + b.width
			&& a.y + a.height <= b.y + b.height;
	}

	public scoreRect(width: number, height: number, method: string): object {
		var score1: number;
		var score2: number;
		var newNode: PIXI.Rectangle;
		var result: any = {};

		result.score1 = Number.MAX_VALUE;
		result.score2 = Number.MAX_VALUE;

		if (method == "area") {
			this.FindPositionForNewNodeBestAreaFit(width, height, result);
		}
		else {
			this.findPositionForNewNodeBestShortSideFit(width, height, result);
		}
		/*switch(method)
		{
		case "RectBestShortSideFit":  findPositionForNewNodeBestShortSideFit(width, height, result ); break;
		case RectBottomLeftRule: newNode = FindPositionForNewNodeBottomLeft(width, height, score1, score2); break;
		case RectContactPointRule: newNode = FindPositionForNewNodeContactPoint(width, height, score1); 
			score1 = -score1; // Reverse since we are minimizing, but for contact point score bigger is better.
			break;
		case RectBestLongSideFit: newNode = FindPositionForNewNodeBestLongSideFit(width, height, score2, score1); break;
		case RectBestAreaFit: newNode = FindPositionForNewNodeBestAreaFit(width, height, score1, score2); break;
		}*/

		newNode = result.bestNode;
		// Cannot fit the current rectangle.
		if (newNode.height == 0) {
			result.score1 = Number.MAX_VALUE;
			result.score2 = Number.MAX_VALUE;
			result.failed = true;
		}

		return result;
	}

	public findPositionForNewNodeBestShortSideFit(width: number, height: number, output: any): void {
		var bestShortSideFit: number = 0;
		var bestLongSideFit: number = 0;
		var bestNode: PIXI.Rectangle = new PIXI.Rectangle();


		bestShortSideFit = Number.MAX_VALUE;
		var len: number = this.freeRectangles.length;

		for (var i: number = 0; i < len; ++i) {
			// Try to place the rectangle in upright (non-freeRectangles) orientation.
			if (this.freeRectangles[i].width >= width && this.freeRectangles[i].height >= height) {
				var leftoverHoriz: number = Math.abs(this.freeRectangles[i].width - width);
				var leftoverVert: number = Math.abs(this.freeRectangles[i].height - height);
				var shortSideFit: number = Math.min(leftoverHoriz, leftoverVert);
				var longSideFit: number = Math.max(leftoverHoriz, leftoverVert);

				if (shortSideFit < bestShortSideFit || (shortSideFit == bestShortSideFit && longSideFit < bestLongSideFit)) {
					bestNode.x = this.freeRectangles[i].x;
					bestNode.y = this.freeRectangles[i].y;
					bestNode.width = width;
					bestNode.height = height;
					bestShortSideFit = shortSideFit;
					bestLongSideFit = longSideFit;
				}
			}

			/*if (freeRectangles[i].width >= height && freeRectangles[i].height >= width)
			{
				number flippedLeftoverHoriz = abs(freeRectangles[i].width - height);
				number flippedLeftoverVert = abs(freeRectangles[i].height - width);
				number flippedShortSideFit = min(flippedLeftoverHoriz, flippedLeftoverVert);
				number flippedLongSideFit = max(flippedLeftoverHoriz, flippedLeftoverVert);

				if (flippedShortSideFit < bestShortSideFit || (flippedShortSideFit == bestShortSideFit && flippedLongSideFit < bestLongSideFit))
				{
					bestNode.x = freeRectangles[i].x;
					bestNode.y = freeRectangles[i].y;
					bestNode.width = height;
					bestNode.height = width;
					bestShortSideFit = flippedShortSideFit;
					bestLongSideFit = flippedLongSideFit;
				}
			}*/
		}

		output.score1 = bestShortSideFit;
		output.score2 = bestShortSideFit;
		output.bestNode = bestNode;

	}

	public FindPositionForNewNodeBestAreaFit(width: number, height: number, output: any): void {
		var bestAreaFitScore: number = 0;
		var bestNode: PIXI.Rectangle = new PIXI.Rectangle();

		var len: number = this.freeRectangles.length;

		var inputRectArea: number = width * height;

		for (var i: number = 0; i < len; ++i) {
			// Try to place the rectangle in upright (non-freeRectangles) orientation.
			if (this.freeRectangles[i].width >= width && this.freeRectangles[i].height >= height) {
				var freeRectArea: number = this.freeRectangles[i].width * this.freeRectangles[i].height;
				var score: number = inputRectArea / freeRectArea;

				if (score > bestAreaFitScore) {
					bestNode.x = this.freeRectangles[i].x;
					bestNode.y = this.freeRectangles[i].y;
					bestNode.width = width;
					bestNode.height = height;
					bestAreaFitScore = score;

				}
			}

			/*if (freeRectangles[i].width >= height && freeRectangles[i].height >= width)
			{
				number flippedLeftoverHoriz = abs(freeRectangles[i].width - height);
				number flippedLeftoverVert = abs(freeRectangles[i].height - width);
				number flippedShortSideFit = min(flippedLeftoverHoriz, flippedLeftoverVert);
				number flippedLongSideFit = max(flippedLeftoverHoriz, flippedLeftoverVert);

				if (flippedShortSideFit < bestShortSideFit || (flippedShortSideFit == bestShortSideFit && flippedLongSideFit < bestLongSideFit))
				{
					bestNode.x = freeRectangles[i].x;
					bestNode.y = freeRectangles[i].y;
					bestNode.width = height;
					bestNode.height = width;
					bestShortSideFit = flippedShortSideFit;
					bestLongSideFit = flippedLongSideFit;
				}
			}*/
		}

		output.score1 = bestAreaFitScore;
		output.score2 = bestAreaFitScore;
		output.bestNode = bestNode;

	}

	public splitFreeNode(freeNode: PIXI.Rectangle, usedNode: PIXI.Rectangle): boolean {
		// Test with SAT if the rectangles even intersect.
		if (usedNode.x >= freeNode.x + freeNode.width || usedNode.x + usedNode.width <= freeNode.x ||
			usedNode.y >= freeNode.y + freeNode.height || usedNode.y + usedNode.height <= freeNode.y)
			return false;

		if (usedNode.x < freeNode.x + freeNode.width && usedNode.x + usedNode.width > freeNode.x) {
			// New node at the top side of the used node.
			if (usedNode.y > freeNode.y && usedNode.y < freeNode.y + freeNode.height) {
				var newNode: PIXI.Rectangle = new PIXI.Rectangle(freeNode.x, freeNode.y, freeNode.width, freeNode.height);
				newNode.height = usedNode.y - newNode.y;
				this.freeRectangles.push(newNode);
			}

			// New node at the bottom side of the used node.
			if (usedNode.y + usedNode.height < freeNode.y + freeNode.height) {
				newNode = new PIXI.Rectangle(freeNode.x, freeNode.y, freeNode.width, freeNode.height);
				newNode.y = usedNode.y + usedNode.height;
				newNode.height = freeNode.y + freeNode.height - (usedNode.y + usedNode.height);
				this.freeRectangles.push(newNode);
			}
		}

		if (usedNode.y < freeNode.y + freeNode.height && usedNode.y + usedNode.height > freeNode.y) {
			// New node at the left side of the used node.
			if (usedNode.x > freeNode.x && usedNode.x < freeNode.x + freeNode.width) {
				newNode = new PIXI.Rectangle(freeNode.x, freeNode.y, freeNode.width, freeNode.height);
				newNode.width = usedNode.x - newNode.x;
				this.freeRectangles.push(newNode);
			}

			// New node at the right side of the used node.
			if (usedNode.x + usedNode.width < freeNode.x + freeNode.width) {
				newNode = new PIXI.Rectangle(freeNode.x, freeNode.y, freeNode.width, freeNode.height);
				newNode.x = usedNode.x + usedNode.width;
				newNode.width = freeNode.x + freeNode.width - (usedNode.x + usedNode.width);
				this.freeRectangles.push(newNode);
			}
		}

		return true;
	}

	public pruneFreeList(): void {

		/// Go through each pair and remove any rectangle that is redundant.
		for (var i: number = 0; i < this.freeRectangles.length; ++i)
			for (var j: number = i + 1; j < this.freeRectangles.length; ++j) {
				if (this.isContainedIn(this.freeRectangles[i], this.freeRectangles[j])) {
					this.freeRectangles.splice(i, 1);
					--i;
					break;
				}
				if (this.isContainedIn(this.freeRectangles[j], this.freeRectangles[i])) {
					this.freeRectangles.splice(j, 1);
					--j;
				}
			}
	}

	public placeRect(node: PIXI.Rectangle): void {
		var numRectanglesToProcess: number = this.freeRectangles.length;
		for (var i: number = 0; i < numRectanglesToProcess; ++i) {
			if (this.splitFreeNode(this.freeRectangles[i], node)) {
				this.freeRectangles.splice(i, 1);
				--i;
				--numRectanglesToProcess;
			}
		}

		this.pruneFreeList();

		//usedRectangles.push(node);
		//		dst.push_back(bestNode); ///\todo Refactor so that this compiles.
	}

	public insertRects(textureDataArray: TextureData[], huristics: string = "", padding: number = 1): boolean {

		var rects: TextureData[] = [];
		var td: TextureData;
		for (var i: number = 0; i < textureDataArray.length; ++i) {
			td = textureDataArray[i];
			rects.push(td);
		}
		var bestNode: PIXI.Rectangle = new PIXI.Rectangle();
		var result: any;
		var rectWidth: number;
		var rectHeight: number;

		if (huristics == "simple") {
			for (i = 0; i < rects.length; ++i) {

				td = rects[i];
				rectWidth = td.img!.width < this.binWidth ? td.img!.width + padding : td.img!.width;
				rectHeight = td.img!.height < this.binHeight ? td.img!.height + padding : td.img!.height;

				result = this.scoreRect(rectWidth, rectHeight, huristics);
				if (result.failed == true) {
					return false;
				}
				bestNode = result.bestNode;
				td.textureRect = bestNode;
				this.placeRect(bestNode);
			}
		}
		else {
			while (rects.length > 0) {
				var bestScore1: number = Number.MAX_VALUE;
				var bestScore2: number = Number.MAX_VALUE;
				var bestRectIndex: number = -1;
				// find the rect scoring the highest
				for (i = 0; i < rects.length; ++i) {
					td = rects[i];
					rectWidth = td.img!.width < this.binWidth ? td.img!.width + padding : td.img!.width;
					rectHeight = td.img!.height < this.binHeight ? td.img!.height + padding : td.img!.height;

					result = this.scoreRect(rectWidth, rectHeight, huristics);

					if (result.score1 < bestScore1 || (result.score1 == bestScore1 && result.score2 < bestScore2)) {
						bestScore1 = result.score1;
						bestScore2 = result.score2;
						bestNode = result.bestNode;
						td.textureRect = bestNode;
						bestRectIndex = i;
					}
				}

				if (bestRectIndex == -1) {
					return false;
				}

				this.placeRect(bestNode);
				rects.splice(bestRectIndex, 1);
			}
		}

		for (i = 0; i < textureDataArray.length; ++i) {
			td = textureDataArray[i];
			if (td.textureRect) {
				td.textureRect.width -= padding;
				td.textureRect.height -= padding;
			}
		}

		return true;
	}


}

