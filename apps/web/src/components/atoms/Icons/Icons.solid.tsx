import {
  Plus,
  X,
  Images,
  Trash2,
  Upload,
  ArrowLeft,
  EllipsisVertical,
  Loader2,
} from "lucide-react";

import type { IconProps } from "./Icons.types";

export const PlusSolid      = (props: IconProps) => <Plus              {...props} />;
export const CloseSolid     = (props: IconProps) => <X                 {...props} />;
export const ImagesSolid    = (props: IconProps) => <Images            {...props} />;
export const TrashSolid     = (props: IconProps) => <Trash2            {...props} />;
export const UploadSolid    = (props: IconProps) => <Upload            {...props} />;
export const ArrowLeftSolid = (props: IconProps) => <ArrowLeft         {...props} />;
export const MoreSolid      = (props: IconProps) => <EllipsisVertical  {...props} />;
export const SpinnerSolid   = ({ className, ...props }: IconProps) => (
  <Loader2 className={`lucide-spin${className ? ` ${className}` : ""}`} {...props} />
);
