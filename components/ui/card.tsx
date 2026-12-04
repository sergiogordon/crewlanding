// Adapted from shadcn/ui's New York Card registry, MIT.
// https://github.com/shadcn-ui/ui/blob/main/apps/v4/registry/new-york-v4/ui/card.tsx
// This local copy composes the slots with the tenant quote theme.
import type { ComponentProps } from "react";

export function Card(props: ComponentProps<"div">) {
  return <div {...props} data-slot="card" />;
}

export function CardHeader(props: ComponentProps<"div">) {
  return <div {...props} data-slot="card-header" />;
}

export function CardContent(props: ComponentProps<"div">) {
  return <div {...props} data-slot="card-content" />;
}

export function CardFooter(props: ComponentProps<"div">) {
  return <div {...props} data-slot="card-footer" />;
}
