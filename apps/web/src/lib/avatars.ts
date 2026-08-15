import { createAvatar } from "@dicebear/core";
import { bottts, glass, icons, rings, shapes } from "@dicebear/collection";

export type AvatarEntityType =
  "agent" | "workflow" | "team" | "template" | "tool" | "workspace";

const STYLE_MAP = {
  agent: bottts,
  workflow: shapes,
  team: rings,
  template: glass,
  tool: icons,
  workspace: shapes,
} as const;

const BRAND_COLORS = ["17d630", "0a0a0a", "141414", "a1a1aa", "3ee64d"];

export function getAvatarDataUri(
  seed: string,
  type: AvatarEntityType = "workflow",
  size = 40,
): string {
  const style = STYLE_MAP[type] ?? shapes;
  const avatar = createAvatar(style, {
    seed,
    size,
    backgroundColor: BRAND_COLORS,
  });
  return avatar.toDataUri();
}

export function getAvatarSvg(
  seed: string,
  type: AvatarEntityType = "workflow",
  size = 40,
): string {
  const style = STYLE_MAP[type] ?? shapes;
  const avatar = createAvatar(style, {
    seed,
    size,
    backgroundColor: BRAND_COLORS,
  });
  return avatar.toString();
}
