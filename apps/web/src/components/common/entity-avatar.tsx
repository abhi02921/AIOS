"use client";

import Image from "next/image";
import { useMemo } from "react";
import { getAvatarDataUri, type AvatarEntityType } from "@/lib/avatars";
import { cn } from "@/lib/utils/cn";

const SIZE_MAP = { sm: 28, md: 40, lg: 64, xs: 20 } as const;

export function EntityAvatar({
  id,
  type = "workflow",
  size = "md",
  className,
  alt,
}: {
  id: string;
  type?: AvatarEntityType;
  size?: keyof typeof SIZE_MAP;
  className?: string;
  alt?: string;
}) {
  const px = SIZE_MAP[size];
  const src = useMemo(() => getAvatarDataUri(id, type, px), [id, type, px]);

  return (
    <Image
      src={src}
      alt={alt ?? `${type} avatar`}
      width={px}
      height={px}
      unoptimized
      className={cn(
        "rounded-xl ring-1 ring-black/5 dark:ring-white/10",
        className,
      )}
    />
  );
}
