// Where things sit in the world, in both orientations.

export const FOV = (50 * Math.PI) / 180;
export const BASE_DISTANCE = { landscape: 90, portrait: 190 };

export const waterline = (portrait: boolean): number => (portrait ? -44 : -24);

/** landscape shell position -> world x / y */
export const placeX = (x: number, portrait: boolean): number => (portrait ? x * 0.5 : x);
export const placeY = (y: number, portrait: boolean): number => (portrait ? y * 1.8 + 4 : y);

/** the three nouka: world x, z and yaw (radians). Lanterns rise from them, comet fans launch from them. */
export const BOATS = {
  landscape: [
    { x: -36, z: 8, yaw: 0.15 },
    { x: 8, z: 14, yaw: -0.1 },
    { x: 40, z: 6, yaw: -0.2 },
  ],
  portrait: [
    { x: -20, z: 10, yaw: 0.15 },
    { x: 3, z: 18, yaw: -0.1 },
    { x: 22, z: 8, yaw: -0.2 },
  ],
};
