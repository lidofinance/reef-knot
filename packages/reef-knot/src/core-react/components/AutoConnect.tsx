import { useAutoConnectRun } from '../hooks/useAutoConnect';

export const AutoConnect = ({ autoConnect }: { autoConnect: boolean }) => {
  useAutoConnectRun(autoConnect, true);
  return null;
};
