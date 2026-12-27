import { Modal } from 'antd';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useI18n } from '../useI18n';

type DirtyGuard = () => boolean;

interface UnsavedChangesValue {
  setGuard: (guard: DirtyGuard | null) => void;
  requestLeave: () => Promise<boolean>;
}

const UnsavedChangesContext = createContext<UnsavedChangesValue | null>(null);

export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const guardRef = useRef<DirtyGuard | null>(null);
  const resolveRef = useRef<((leave: boolean) => void) | null>(null);
  const [prompting, setPrompting] = useState(false);

  const setGuard = useCallback((guard: DirtyGuard | null) => {
    guardRef.current = guard;
  }, []);

  const requestLeave = useCallback(() => {
    if (!guardRef.current?.()) return Promise.resolve(true);
    if (resolveRef.current) return Promise.resolve(false);
    setPrompting(true);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!guardRef.current?.()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const settle = (leave: boolean) => {
    setPrompting(false);
    const resolve = resolveRef.current;
    resolveRef.current = null;
    resolve?.(leave);
  };

  return (
    <UnsavedChangesContext.Provider value={{ setGuard, requestLeave }}>
      {children}
      <Modal
        open={prompting}
        title={t('settings.unsavedTitle')}
        okText={t('settings.unsavedLeave')}
        cancelText={t('settings.unsavedStay')}
        onOk={() => settle(true)}
        onCancel={() => settle(false)}
        maskClosable={false}
      >
        {t('settings.unsavedHint')}
      </Modal>
    </UnsavedChangesContext.Provider>
  );
}

// oxlint-disable-next-line react/only-export-components
export function useUnsavedChanges(): UnsavedChangesValue {
  const value = useContext(UnsavedChangesContext);
  if (!value) throw new Error('useUnsavedChanges must be used within UnsavedChangesProvider');
  return value;
}
