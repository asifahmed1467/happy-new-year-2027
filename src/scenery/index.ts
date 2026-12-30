// Scenery: sky, the stitched riverbank, the Martyrs' Memorial, the river, boats and lanterns.
import type { FilmLayers } from '../core/contracts';
import { createBoats } from './boats';
import { createCity } from './city';
import { createLanterns } from './lanterns';
import { createRiver } from './river';
import { createSky } from './sky';
import { createTower } from './tower';

type SceneryLayers = Pick<FilmLayers, 'sky' | 'farTowers' | 'skyline' | 'tower' | 'river' | 'boats' | 'lanterns'>;

export function createScenery(): SceneryLayers {
  const city = createCity();
  return {
    sky: createSky(),
    farTowers: city.farTowers,
    skyline: city.skyline,
    tower: createTower(),
    river: createRiver(),
    boats: createBoats(),
    lanterns: createLanterns(),
  };
}
