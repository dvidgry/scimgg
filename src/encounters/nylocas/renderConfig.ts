import {
  NYLOCAS_RANGED_PROJECTILES,
  NYLOCAS_STYLES,
  NYLOCAS_SUPPORT_NPC_ID,
  NYLOCAS_VISUALS,
  nylocasNpcId,
} from '../../npcs/nylocas/constants';
import { GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS } from '../../render/effects/spotAnimRenderPolicy';
import type { AuthoredEncounterRenderConfig } from '../../render/scene/encounterRenderConfig';
import { BOT_SPOTANIMS } from './botVisuals';

/** The room and its three lanes from the cache, the Nylocas, and the graphics of the bots' attacks. */
export const NYLOCAS_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  locRender: { bounds: { minX: 12, maxX: 51, minY: 5, maxY: 36 }, levels: [0] },
  spotAnimIds: [
    ...NYLOCAS_STYLES.flatMap((style) => [NYLOCAS_VISUALS[style].deathGraphic, NYLOCAS_VISUALS[style].explodeGraphic]),
    ...Object.values(NYLOCAS_RANGED_PROJECTILES),
    ...BOT_SPOTANIMS,
  ],
  preloadNpcTypes: [
    { npcTypeId: NYLOCAS_SUPPORT_NPC_ID },
    ...NYLOCAS_STYLES.flatMap((style) =>
      ([1, 2] as const).flatMap((size) =>
        [false, true].map((aggressive) => {
          const { idle, walk, attack, explode, death } = NYLOCAS_VISUALS[style];
          return {
            npcTypeId: nylocasNpcId(style, size, aggressive),
            idleSeqId: idle,
            walkSeqId: walk,
            attackClips: { attack, explode },
            // Its last frame holds until it is gone, as Verzik's Nylocas do.
            loopingAttackClips: ['explode'],
            deathSeqId: death,
            holdDeathUntilRemoved: true,
            depthBias: GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS,
          };
        }),
      ),
    ),
  ],
};
