import Link from "next/link";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { StatusPill } from "@/components/common/status-pill";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils/cn";
import type { AvatarEntityType } from "@/lib/avatars";

export function EntityCard({
  id,
  name,
  description,
  type,
  href,
  meta,
  status,
  className,
}: {
  id: string;
  name: string;
  description?: string | null;
  type: AvatarEntityType;
  href: string;
  meta?: React.ReactNode;
  status?: string;
  className?: string;
}) {
  return (
    <Link href={href} className={cn("group block", className)}>
      <Card className="h-full p-4 transition hover:-translate-y-0.5 hover:shadow-md hover:ring-2 hover:ring-accent/20 motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <div className="flex items-start gap-3">
          <EntityAvatar id={id} type={type} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-semibold group-hover:text-accent">
                {name}
              </h3>
              {status ? <StatusPill status={status} /> : null}
            </div>
            {description ? (
              <p className="mt-1 line-clamp-2 text-sm text-zinc-500">
                {description}
              </p>
            ) : null}
            {meta ? (
              <div className="mt-2 text-xs text-zinc-400">{meta}</div>
            ) : null}
          </div>
        </div>
      </Card>
    </Link>
  );
}
