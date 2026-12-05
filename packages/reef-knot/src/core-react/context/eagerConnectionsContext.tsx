import React, { createContext, useState } from 'react';
import type { EagerConnections } from '../helpers/eagerConnection';

export const EagerConnectionsContext = createContext<EagerConnections | null>(
  null,
);

export const EagerConnectionsProvider = ({
  children,
}: React.PropsWithChildren) => {
  // Keep the map across renders. A remount starts fresh even if the old modal is still pending.
  const [connections] = useState<EagerConnections>(() => new WeakMap());

  return (
    <EagerConnectionsContext.Provider value={connections}>
      {children}
    </EagerConnectionsContext.Provider>
  );
};
