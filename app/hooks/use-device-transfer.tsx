import { useState } from "react";
import { KoreaderTransfer } from "~/components/workspace/koreader-transfer";

export function useDeviceTransfer() {
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [transfer, setTransfer] = useState<string | null | undefined>(undefined);
  return {
    openTransfer: setTransfer,
    transferDialog: transfer !== undefined && (
      <KoreaderTransfer
        folder={folder}
        onFolderChange={setFolder}
        initialId={transfer}
        close={() => setTransfer(undefined)}
      />
    ),
  };
}
