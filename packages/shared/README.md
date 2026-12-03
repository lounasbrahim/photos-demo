# @photos/shared

Shared utilities and types used across the monorepo.

## Exports

### `nanoid(size?: number): string`

Generates a unique ID using nanoid. Default size is 21 characters.

```typescript
import { nanoid } from "@photos/shared";

const id = nanoid();     // "V1StGXR8_Z5jdHi6B-myT"
const short = nanoid(12); // "V1StGXR8_Z5j"
```

### Types

```typescript
import type { CropInfo } from "@photos/shared/types";

const crop: CropInfo = {
  top: 0,
  left: 10,
  width: 80,
  height: 100,
  rotation: 0, // optional
};
```

## Structure

```
src/
├── id.ts              ← nanoid wrapper
├── index.ts           ← Main exports
└── types/
    ├── crop.ts        ← CropInfo type
    └── index.ts       ← Type re-exports
```
