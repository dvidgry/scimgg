import type React from 'react';
import type { DoomAttackStyle } from '../encounters/doom/snapshot';
import { PRAYER } from '../resourcePack';

const PROTECTS: Readonly<Record<DoomAttackStyle, { readonly icon: string; readonly name: string }>> = {
  magic: { icon: 'protect_from_magic', name: 'Protect from Magic' },
  range: { icon: 'protect_from_missiles', name: 'Protect from Missiles' },
  melee: { icon: 'protect_from_melee', name: 'Protect from Melee' },
};

/** The prayer that protects from a style, as the prayer book draws it. */
export const ProtectIcon: React.FC<{ readonly style: DoomAttackStyle }> = ({ style }) => (
  <img src={PRAYER.icon(PROTECTS[style].icon)} alt={PROTECTS[style].name} draggable={false} />
);
