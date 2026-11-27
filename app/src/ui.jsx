import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// ---------- Toast ----------

const ToastCtx = createContext(null);

export function ToastProvider({ children }) {
  const [msgs, setMsgs] = useState([]);
  const id = useRef(0);

  const add = useCallback((texto, tipo = 'info') => {
    const key = ++id.current;
    setMsgs((p) => [...p, { key, texto, tipo }]);
    setTimeout(() => setMsgs((p) => p.filter((m) => m.key !== key)), 4000);
  }, []);

  const toast = useCallback(
    (texto) => add(texto, 'info'),
    [add]
  );
  toast.ok = (texto) => add(texto, 'ok');
  toast.erro = (texto) => add(texto, 'erro');
  toast.info = (texto) => add(texto, 'info');

  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toast-container">
        {msgs.map((m) => (
          <div key={m.key} className={`toast toast-${m.tipo}`}>
            {m.texto}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

// ---------- Modal ----------

export function Modal({ aberto, fechar, titulo, children, largo }) {
  useEffect(() => {
    if (!aberto) return;
    const esc = (e) => e.key === 'Escape' && fechar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberto, fechar]);

  if (!aberto) return null;
  return (
    <div className="modal-fundo" onClick={fechar}>
      <div
        className={`modal ${largo ? 'modal-largo' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-cabecalho">
          <h3>{titulo}</h3>
          <button onClick={fechar} className="modal-fechar">&times;</button>
        </div>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  );
}

// ---------- Carregando / Erro ----------

export function Carregando({ msg }) {
  return (
    <div className="carregando">
      <div className="spinner" />
      <span>{msg || 'Carregando...'}</span>
    </div>
  );
}

export function Erro({ msg }) {
  return <div className="erro-box">{msg}</div>;
}

// ---------- useDados ----------

export function useDados(fn, deps = []) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const ver = useRef(0);

  const carregar = useCallback(async () => {
    const v = ++ver.current;
    setCarregando(true);
    setErro(null);
    try {
      const r = await fn();
      if (v === ver.current) setDados(r);
    } catch (e) {
      if (v === ver.current) setErro(e.message || 'Erro desconhecido');
    } finally {
      if (v === ver.current) setCarregando(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { carregar(); }, [carregar]);

  return { dados, erro, carregando, recarregar: carregar, setDados };
}
