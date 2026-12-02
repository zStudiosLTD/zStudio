export class MathUtils {
  static radiansToDegrees(radians: number) {
    if (isNaN(radians)) {
      return 0;
    }
    return radians * (180 / Math.PI);
  }

  static degreesToRads(degrees: number) {
    if (isNaN(degrees)) {
      return 0;
    }
    return degrees * (Math.PI / 180);
  }

  static fixNumber(num: number): number {
    if (isNaN(num)) {
      return 0;
    }
    return parseFloat(num.toFixed(2));
  }

  static fixNumberToString(num: number): string {
    if (isNaN(num)) {
      return "0.00";
    }
    return parseFloat(num.toFixed(2)).toString();
  }

  static fixStringNumberToString(num: string): string {
    if (isNaN(Number(num))) {
      return "0.00";
    }
    return Number(num).toFixed(2);
  }

  static fixStringNumber(num: string): number {
    if (isNaN(Number(num))) {
      return 0;
    }
    return parseFloat(Number(num).toFixed(2));
  }
}