import {
  createContext,
  useState,
  useContext,
  useRef,
  useMemo,
} from "react";
import type { FC, ReactNode } from "react";
import { UploadProgressBanner } from "@/components/organisms/UploadProgressBanner";

export type UploadState = "UPLOADING" | "FINISHED";

export type UploadInfo = {
  state: UploadState;
  progress: number;
  code?: number;
};

export type UploadContextType = {
  states: Map<File, UploadInfo>;
  onUploadStart: () => void;
  onUploadProgress: (file: File, info: UploadInfo) => void;
  onUploadFinish: (codes: number[]) => void;
  finished: number;
  successes: number;
  total: number;
};

const QUEUE_PERSISTENCE = 3000;

const UploadContext = createContext<UploadContextType>({
  states: new Map(),
  onUploadStart: () => {},
  onUploadProgress: () => {},
  onUploadFinish: () => {},
  finished: 0,
  successes: 0,
  total: 0,
});

type Props = { children: ReactNode };

export const UploadProvider: FC<Props> = ({ children }) => {
  const [states, setStates] = useState(new Map<File, UploadInfo>());
  const timeoutRef = useRef<number>(undefined);

  const context = useMemo(
    () => ({
      states,
      onUploadStart: () => {
        window.clearTimeout(timeoutRef.current);
      },
      onUploadProgress: (file: File, info: UploadInfo) => {
        setStates((s) => new Map(s).set(file, info));
      },
      onUploadFinish: (codes: number[]) => {
        timeoutRef.current = window.setTimeout(() => {
          setStates(new Map());
        }, QUEUE_PERSISTENCE);
      },
      finished: [...states.values()].filter((i) => i.state === "FINISHED")
        .length,
      successes: [...states.values()].filter(
        (i) => i.state === "FINISHED" && i.code === 201,
      ).length,
      total: states.size,
    }),
    [states],
  );

  return (
    <UploadContext.Provider value={context}>
      {children}
      <UploadProgressBanner />
    </UploadContext.Provider>
  );
};

export const useUploadContext = () => useContext(UploadContext);
