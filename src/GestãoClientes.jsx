import { useEffect, useMemo, useState } from "react";
import { db, auth, storage, firebaseApp } from "@guitartech/firebase";
import {
  collection,
  query,
  onSnapshot,
  getDocs,
  setDoc,
  deleteDoc,
  doc,
  updateDoc,
} from "firebase/firestore";
import { useAuth } from "./AuthProvider";

/* ====================== UI Helpers (só visual) ====================== */

function Card({ children, className = "" }) {
  return (
    <section className={`bg-white rounded-2xl ring-1 ring-slate-200 shadow-sm ${className}`}>
      {children}
    </section>
  );
}

function CardHeader({ title, actions, subtitle }) {
  return (
    <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-600 mt-0.5">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

function CardBody({ children, className = "" }) {
  return <div className={`p-5 ${className}`}>{children}</div>;
}

function Field({ label, children }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="text-sm text-slate-800">{children}</div>
    </div>
  );
}

function Input({ ...props }) {
  return (
    <input
      {...props}
      className={`w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm ${props.className || ""}`}
    />
  );
}

function Textarea({ ...props }) {
  return (
    <textarea
      {...props}
      className={`w-full px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm ${props.className || ""}`}
    />
  );
}

function Badge({ children }) {
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 text-slate-700 px-2 py-1 text-xs ring-1 ring-slate-200">
      {children}
    </span>
  );
}

function PillButton({ children, variant = "solid", color = "blue", ...props }) {
  const palette = {
    blue: {
      solid: "bg-blue-600 hover:bg-blue-700 text-white",
      ghost: "bg-blue-50 text-blue-700 hover:bg-blue-100 ring-1 ring-blue-200",
      outline: "text-blue-700 ring-1 ring-blue-300 hover:bg-blue-50",
    },
    red: {
      solid: "bg-red-600 hover:bg-red-700 text-white",
      ghost: "bg-red-50 text-red-700 hover:bg-red-100 ring-1 ring-red-200",
      outline: "text-red-700 ring-1 ring-red-300 hover:bg-red-50",
    },
    slate: {
      solid: "bg-slate-800 hover:bg-slate-900 text-white",
      ghost: "bg-slate-50 text-slate-800 hover:bg-slate-100 ring-1 ring-slate-200",
      outline: "text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50",
    },
    green: {
      solid: "bg-green-600 hover:bg-green-700 text-white",
      ghost: "bg-green-50 text-green-700 hover:bg-green-100 ring-1 ring-green-200",
      outline: "text-green-700 ring-1 ring-green-300 hover:bg-green-50",
    },
  };
  return (
    <button
      {...props}
      className={`px-3 py-2 rounded-lg text-sm transition ${palette[color][variant]} ${props.className || ""}`}
      type={props.type || "button"}
    >
      {children}
    </button>
  );
}

/* =============== Debounce para pesquisa (mantido) =============== */

const useDebounce = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const h = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(h);
  }, [value, delay]);
  return debouncedValue;
};

/* ============================= Página ============================= */

export default function GestaoClientes() {
  const { user } = useAuth();
  const [clientes, setClientes] = useState([]);
  const [selecionado, setSelecionado] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pesquisaGeral, setPesquisaGeral] = useState("");
  const [modalExcluirCliente, setModalExcluirCliente] = useState(null);
  const [modalExcluirInstrumento, setModalExcluirInstrumento] = useState(null);
  const [modalTransferirInstrumento, setModalTransferirInstrumento] = useState(null);
  const [modalExcluirServico, setModalExcluirServico] = useState(null);
  const [clienteSelecionado, setClienteSelecionado] = useState(null);
  const pesquisaDebounced = useDebounce(pesquisaGeral, 500);

  // Estados de edição do cliente
  const [editando, setEditando] = useState(false);
  const [draft, setDraft] = useState({
    nome: "",
    contacto: "",
    email: "",
    morada: "",
    nif: "",
  });

  // Mantém a lógica de leitura exatamente igual
  useEffect(() => {
    const q = query(collection(db, "empresas", user.uid, "clientes"));
    const unsubscribe = onSnapshot(q, async (snap) => {
      const clientesData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const clientesComInstrumentos = await Promise.all(
        clientesData.map(async (c) => {
          const instSnap = await getDocs(
            collection(db, "empresas", user.uid, "clientes", c.id, "instrumentos")
          );
          const instrumentos = instSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
          return { ...c, instrumentos };
        })
      );
      setClientes(clientesComInstrumentos);

      // se o selecionado ainda existir, atualiza-o
      if (selecionado) {
        const refreshed = clientesComInstrumentos.find((x) => x.id === selecionado.id);
        if (refreshed) {
          setSelecionado(refreshed);
          if (!editando) {
            setDraft({
              nome: refreshed.nome || "",
              contacto: refreshed.contacto || "",
              email: refreshed.email || "",
              morada: refreshed.morada || "",
              nif: refreshed.nif || "",
            });
          }
        } else {
          setSelecionado(null);
          setEditando(false);
        }
      }
      setLoading(false);
    });
    return unsubscribe;
  }, [user?.uid]); // <— exatamente como tinhas, sem alterar a origem dos dados

  // Preenche draft quando escolhes um cliente
  const onSelecionarCliente = (c) => {
    setSelecionado(c);
    setEditando(false);
    setDraft({
      nome: c.nome || "",
      contacto: c.contacto || "",
      email: c.email || "",
      morada: c.morada || "",
      nif: c.nif || "",
    });
  };

  /* ======================= Ações (mantidas) ======================= */

  const apagarServicoAnterior = async (clienteId, instrumentoId, index) => {
    const instrumentoRef = doc(
      db,
      "empresas",
      user.uid,
      "clientes",
      clienteId,
      "instrumentos",
      instrumentoId
    );
    const instSnap = await getDocs(
      collection(db, "empresas", user.uid, "clientes", clienteId, "instrumentos")
    );
    const instDoc = instSnap.docs.find((d) => d.id === instrumentoId);
    if (!instDoc) return;

    const instData = instDoc.data();
    const servicos = Array.isArray(instData.servicosAnteriores)
      ? [...instData.servicosAnteriores]
      : [];
    servicos.splice(index, 1);

    await updateDoc(instrumentoRef, { servicosAnteriores: servicos });
    setModalExcluirServico(null);
  };

  const excluirCliente = async (clienteId) => {
    try {
      await deleteDoc(doc(db, "empresas", user.uid, "clientes", clienteId));
      setModalExcluirCliente(null);
      setSelecionado(null);
      setEditando(false);
    } catch (error) {
      console.error("Erro ao excluir cliente:", error);
    }
  };

  const excluirInstrumento = async (clienteId, instrumentoId) => {
    try {
      await deleteDoc(
        doc(db, "empresas", user.uid, "clientes", clienteId, "instrumentos", instrumentoId)
      );
      setModalExcluirInstrumento(null);
    } catch (error) {
      console.error("Erro ao excluir instrumento:", error);
    }
  };

  const transferirInstrumento = async (clienteOrigemId, instrumentoId, clienteDestinoId) => {
    try {
      const instrumentoRef = doc(
        db,
        "empresas",
        user.uid,
        "clientes",
        clienteOrigemId,
        "instrumentos",
        instrumentoId
      );
      const instrumentoSnap = await getDocs(
        collection(db, "empresas", user.uid, "clientes", clienteOrigemId, "instrumentos")
      );
      const instrumentoDoc = instrumentoSnap.docs.find((d) => d.id === instrumentoId);
      if (!instrumentoDoc) return;

      const instrumentoData = instrumentoDoc.data();

      // Adiciona ao destino com o MESMO id
      await setDoc(
        doc(db, "empresas", user.uid, "clientes", clienteDestinoId, "instrumentos", instrumentoId),
        instrumentoData
      );

      await deleteDoc(instrumentoRef);
      setModalTransferirInstrumento(null);
      alert("Instrumento transferido com sucesso!");
    } catch (error) {
      console.error("Erro ao transferir instrumento:", error);
    }
  };

  /* =================== Edição dos dados do cliente =================== */

  const algoMudou = useMemo(() => {
    if (!selecionado) return false;
    const cmp = (a, b) => (a || "").trim() !== (b || "").trim();
    return (
      cmp(draft.nome, selecionado.nome) ||
      cmp(draft.contacto, selecionado.contacto) ||
      cmp(draft.email, selecionado.email) ||
      cmp(draft.morada, selecionado.morada) ||
      cmp(draft.nif, selecionado.nif)
    );
  }, [draft, selecionado]);

  const guardarEdicaoCliente = async () => {
    if (!selecionado) return;
    try {
      const ref = doc(db, "empresas", user.uid, "clientes", selecionado.id);
      await updateDoc(ref, {
        nome: draft.nome || "",
        contacto: draft.contacto || "",
        email: draft.email || "",
        morada: draft.morada || "",
        nif: draft.nif || "",
      });
      setEditando(false);
    } catch (e) {
      console.error("Erro a guardar cliente:", e);
      alert("Não foi possível guardar as alterações do cliente.");
    }
  };

  const cancelarEdicao = () => {
    if (!selecionado) return;
    setDraft({
      nome: selecionado.nome || "",
      contacto: selecionado.contacto || "",
      email: selecionado.email || "",
      morada: selecionado.morada || "",
      nif: selecionado.nif || "",
    });
    setEditando(false);
  };

  /* ======================= Pesquisa (mantida) ======================= */

  const filtrarClientes = (clientesArr) => {
    const filtro = pesquisaDebounced.toLowerCase();
    return clientesArr.filter((c) => {
      const bateCliente =
        c.nome?.toLowerCase().includes(filtro) || c.contacto?.toLowerCase().includes(filtro);
      const bateCodigo = c.codigo?.toLowerCase().includes(filtro);
      const bateInstrumento = c.instrumentos?.some((inst) =>
        [inst.tipoInstrumento, inst.marca, inst.modelo, inst.numeroSerie].some((campo) =>
          campo?.toLowerCase().includes(filtro)
        )
      );
      return bateCliente || bateInstrumento || bateCodigo;
    });
  };

  /* ====================== Helpers de formatação ====================== */

  const formatLabel = (key) => {
    const map = {
      upgrades: "Upgrades",
      outros: "Outros",
      cordasAplicadas: "Cordas aplicadas",
      afinacao: "Afinação",
      acao12LowE: "Ação 12º Fret Low E",
      acao12HighE: "Ação 12º Fret High E",
      acao1Fret: "Ação 1º Fret",
      alturaPickups: "Altura dos pickups",
    };
    return map[key] || key;
  };

  const formatDate = (dateString) => {
    if (!dateString) return "—";
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString();
  };

  if (loading) {
    return (
      <div className="p-6">
        <Card>
          <CardBody>
            <p className="text-slate-600">A carregar clientes…</p>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-2xl md:text-3xl font-bold text-slate-900 text-center">Gestão de Clientes</h2>

      {/* Barra lateral com pesquisa + lista */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1 space-y-3">
          <Card>
            <CardHeader
              title="Clientes"
              subtitle="Pesquisa rápida por nome, contacto, código ou instrumento"
            />
            <CardBody>
              <Input
                type="search"
                placeholder="Pesquisar cliente, código ou instrumento…"
                value={pesquisaGeral}
                onChange={(e) => {
                  setPesquisaGeral(e.target.value);
                  setSelecionado(null);
                  setEditando(false);
                }}
              />
            </CardBody>
          </Card>

          <Card className="max-h-[70vh] overflow-hidden">
            <CardBody className="p-0">
              <ul className="divide-y divide-slate-200 max-h-[70vh] overflow-auto">
                {filtrarClientes(clientes).map((c) => (
                  <li
                    key={c.id}
                    className={`p-4 cursor-pointer hover:bg-slate-50 transition ${
                      selecionado?.id === c.id ? "bg-slate-100" : ""
                    }`}
                    onClick={() => onSelecionarCliente(c)}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 truncate">{c.nome || "—"}</div>
                        <div className="text-xs text-slate-600 truncate">
                          {c.contacto || c.email || "Sem contacto"}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {c.codigo && <Badge>{c.codigo}</Badge>}
                        <span className="text-xs text-slate-500">
                          {c.instrumentos?.length || 0} inst.
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
                {filtrarClientes(clientes).length === 0 && (
                  <li className="p-4 text-slate-500 text-sm">Nenhum resultado encontrado.</li>
                )}
              </ul>
            </CardBody>
          </Card>
        </div>

        {/* Painel do cliente selecionado */}
        <div className="lg:col-span-2 space-y-6">
          {!selecionado ? (
            <Card>
              <CardBody>
                <p className="text-slate-600">Seleciona um cliente para ver os detalhes.</p>
              </CardBody>
            </Card>
          ) : (
            <>
              {/* Card: Dados do cliente (com edição) */}
              <Card>
                <CardHeader
                  title={`Cliente: ${selecionado.nome || "—"}`}
                  subtitle="Dados do cliente"
                  actions={
                    <div className="flex gap-2">
                      {!editando ? (
                        <PillButton onClick={() => setEditando(true)} variant="outline" color="blue">
                          Editar
                        </PillButton>
                      ) : (
                        <>
                          <PillButton
                            onClick={guardarEdicaoCliente}
                            variant="solid"
                            color="green"
                            disabled={!algoMudou}
                          >
                            Guardar
                          </PillButton>
                          <PillButton onClick={cancelarEdicao} variant="outline" color="slate">
                            Cancelar
                          </PillButton>
                        </>
                      )}
                      <PillButton
                        onClick={() => setModalExcluirCliente({ clienteId: selecionado.id })}
                        variant="solid"
                        color="red"
                      >
                        Excluir Cliente
                      </PillButton>
                    </div>
                  }
                />
                <CardBody>
                  {/* Badge do código */}
                  {selecionado.codigo && (
                    <div className="mb-4">
                      <Badge>Código: {selecionado.codigo}</Badge>
                    </div>
                  )}

                  {!editando ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <Field label="Nome">{selecionado.nome || "—"}</Field>
                      <Field label="Contacto / Telemóvel">{selecionado.contacto || "—"}</Field>
                      <Field label="Email">{selecionado.email || "—"}</Field>
                      <Field label="Morada">{selecionado.morada || "—"}</Field>
                      <Field label="NIF">{selecionado.nif || "—"}</Field>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-medium text-slate-600">Nome</label>
                        <Input
                          value={draft.nome}
                          onChange={(e) => setDraft((d) => ({ ...d, nome: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600">Contacto / Telemóvel</label>
                        <Input
                          value={draft.contacto}
                          onChange={(e) => setDraft((d) => ({ ...d, contacto: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600">Email</label>
                        <Input
                          type="email"
                          value={draft.email}
                          onChange={(e) => setDraft((d) => ({ ...d, email: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600">Morada</label>
                        <Textarea
                          rows={2}
                          value={draft.morada}
                          onChange={(e) => setDraft((d) => ({ ...d, morada: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-slate-600">NIF</label>
                        <Input
                          value={draft.nif}
                          onChange={(e) => setDraft((d) => ({ ...d, nif: e.target.value }))}
                        />
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>

              {/* Card: Instrumentos e serviços anteriores (cada instrumento como subcard) */}
              <Card>
                <CardHeader
                  title="Instrumentos do Cliente"
                  subtitle={`${selecionado.instrumentos?.length || 0} registado(s)`}
                />
                <CardBody className="space-y-4">
                  {Array.isArray(selecionado.instrumentos) && selecionado.instrumentos.length > 0 ? (
                    selecionado.instrumentos.map((inst) => (
                      <div
                        key={inst.id}
                        className="rounded-xl ring-1 ring-slate-200 p-4 bg-slate-50"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">
                              {inst.tipoInstrumento || "Instrumento"}{" "}
                              {inst.marca || ""} {inst.modelo || ""}
                            </div>
                            <div className="text-sm text-slate-600">
                              Nº de Série: {inst.numeroSerie || "—"}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <PillButton
                              color="red"
                              onClick={() =>
                                setModalExcluirInstrumento({
                                  clienteId: selecionado.id,
                                  instrumentoId: inst.id,
                                })
                              }
                            >
                              Excluir Instrumento
                            </PillButton>
                            <PillButton
                              color="blue"
                              variant="outline"
                              onClick={() =>
                                setModalTransferirInstrumento({
                                  clienteId: selecionado.id,
                                  instrumentoId: inst.id,
                                })
                              }
                            >
                              Transferir
                            </PillButton>
                          </div>
                        </div>

                        {/* Serviços anteriores */}
                        <div className="mt-4">
                          <div className="text-sm font-medium text-slate-800 mb-2">
                            Serviços Anteriores
                          </div>

                          {Array.isArray(inst.servicosAnteriores) &&
                          inst.servicosAnteriores.length > 0 ? (
                            <ul className="space-y-3">
                              {inst.servicosAnteriores.map((s, idx) => (
                                <li
                                  key={idx}
                                  className="bg-white rounded-lg ring-1 ring-slate-200 p-3"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="text-sm text-slate-900">
                                        <span className="font-semibold">
                                          {s.servicoEfetuado || "Serviço"}
                                        </span>{" "}
                                        — {formatDate(s.dataEntrega)}
                                        {s.status ? ` (${s.status})` : ""}
                                      </div>
                                      {/* Campos extra, só se existirem */}
                                      <div className="mt-1 space-y-1">
                                        {[
                                          "upgrades",
                                          "outros",
                                          "cordasAplicadas",
                                          "afinacao",
                                          "acao12LowE",
                                          "acao12HighE",
                                          "acao1Fret",
                                          "alturaPickups",
                                        ]
                                          .filter((k) => s?.[k])
                                          .map((k) => (
                                            <div
                                              key={k}
                                              className="text-xs text-slate-700"
                                            >
                                              <span className="font-medium">
                                                {formatLabel(k)}:
                                              </span>{" "}
                                              {s[k]}
                                            </div>
                                          ))}
                                      </div>
                                    </div>

                                    <PillButton
                                      color="red"
                                      variant="ghost"
                                      onClick={() =>
                                        setModalExcluirServico({
                                          clienteId: selecionado.id,
                                          instrumentoId: inst.id,
                                          index: idx,
                                        })
                                      }
                                    >
                                      Apagar
                                    </PillButton>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <div className="text-sm text-slate-600 italic">
                              Nenhum serviço anterior registado.
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-slate-600 text-sm italic">
                      Este cliente ainda não tem instrumentos registados.
                    </div>
                  )}
                </CardBody>
              </Card>
            </>
          )}
        </div>
      </div>

      {/* ============================== Modais ============================== */}

      {/* Transferir Instrumento */}
      {modalTransferirInstrumento && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex justify-center items-center z-50">
          <div className="bg-white rounded-2xl ring-1 ring-slate-200 shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-900">Transferir Instrumento</h3>
            <p className="text-slate-700 mt-2">
              Selecione o cliente de destino para o qual deseja transferir este instrumento.
            </p>

            <div className="mt-4">
              <Input
                type="search"
                placeholder="Pesquisar cliente…"
                value={pesquisaGeral}
                onChange={(e) => setPesquisaGeral(e.target.value)}
              />
              <ul className="mt-3 max-h-64 overflow-auto rounded-lg ring-1 ring-slate-200">
                {filtrarClientes(clientes).map((c) => (
                  <li
                    key={c.id}
                    className={`px-3 py-2 cursor-pointer hover:bg-slate-50 ${
                      clienteSelecionado?.id === c.id ? "bg-blue-50" : ""
                    }`}
                    onClick={() => setClienteSelecionado(c)}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-900">{c.nome}</span>
                      <span className="text-xs text-slate-600">{c.contacto || c.email}</span>
                    </div>
                  </li>
                ))}
                {filtrarClientes(clientes).length === 0 && (
                  <li className="px-3 py-2 text-sm text-slate-500">Sem resultados</li>
                )}
              </ul>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <PillButton onClick={() => setModalTransferirInstrumento(null)} variant="outline" color="slate">
                Cancelar
              </PillButton>
              <PillButton
                color="blue"
                onClick={() => {
                  if (!clienteSelecionado) {
                    alert("Selecione um cliente de destino.");
                    return;
                  }
                  transferirInstrumento(
                    modalTransferirInstrumento.clienteId,
                    modalTransferirInstrumento.instrumentoId,
                    clienteSelecionado.id
                  );
                }}
              >
                Confirmar
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {/* Excluir Cliente */}
      {modalExcluirCliente && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex justify-center items-center z-50">
          <div className="bg-white rounded-2xl ring-1 ring-slate-200 shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-900">Confirmar Exclusão</h3>
            <p className="text-slate-700 mt-2">
              Tem a certeza que pretende excluir este cliente? Esta ação não pode ser revertida.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <PillButton onClick={() => setModalExcluirCliente(null)} variant="outline" color="slate">
                Cancelar
              </PillButton>
              <PillButton
                color="red"
                onClick={() => excluirCliente(modalExcluirCliente.clienteId)}
              >
                Confirmar
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {/* Excluir Instrumento */}
      {modalExcluirInstrumento && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex justify-center items-center z-50">
          <div className="bg-white rounded-2xl ring-1 ring-slate-200 shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-900">Confirmar Exclusão</h3>
            <p className="text-slate-700 mt-2">
              Tem a certeza que pretende excluir este instrumento? Esta ação não pode ser revertida.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <PillButton onClick={() => setModalExcluirInstrumento(null)} variant="outline" color="slate">
                Cancelar
              </PillButton>
              <PillButton
                color="red"
                onClick={() =>
                  excluirInstrumento(
                    modalExcluirInstrumento.clienteId,
                    modalExcluirInstrumento.instrumentoId
                  )
                }
              >
                Confirmar
              </PillButton>
            </div>
          </div>
        </div>
      )}

      {/* Excluir Serviço Anterior */}
      {modalExcluirServico && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex justify-center items-center z-50">
          <div className="bg-white rounded-2xl ring-1 ring-slate-200 shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-semibold text-slate-900">Confirmar Exclusão</h3>
            <p className="text-slate-700 mt-2">
              Tem a certeza que pretende excluir este serviço anterior? Esta ação não pode ser revertida.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <PillButton onClick={() => setModalExcluirServico(null)} variant="outline" color="slate">
                Cancelar
              </PillButton>
              <PillButton
                color="red"
                onClick={() =>
                  apagarServicoAnterior(
                    modalExcluirServico.clienteId,
                    modalExcluirServico.instrumentoId,
                    modalExcluirServico.index
                  )
                }
              >
                Confirmar
              </PillButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
