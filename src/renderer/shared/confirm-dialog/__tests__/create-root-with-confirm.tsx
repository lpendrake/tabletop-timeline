import { createRoot, type Root } from 'react-dom/client';
import { ConfirmDialogProvider } from '../confirm-provider';

/** A React root whose `render` wraps every element in a `ConfirmDialogProvider`. */
export function createRootWithConfirm(container: HTMLElement): Root {
  const root = createRoot(container);
  const render = root.render.bind(root);
  root.render = (children) => render(<ConfirmDialogProvider>{children}</ConfirmDialogProvider>);
  return root;
}
