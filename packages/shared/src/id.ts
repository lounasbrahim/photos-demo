import { nanoid as _nanoid } from "nanoid";

export function nanoid(size?: number): string {
  return _nanoid(size ?? 21);
}
