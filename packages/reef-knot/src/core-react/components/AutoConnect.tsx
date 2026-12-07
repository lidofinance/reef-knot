import { useAutoConnect } from '../hooks/useAutoConnect';

export const AutoConnect = ({ onSettled }: { onSettled?: () => void }) => {
  useAutoConnect(true, onSettled);
  return null;
};
