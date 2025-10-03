import { useEffect, useMemo, useState } from "react";
import { db } from "@guitartech/firebase";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  deleteDoc,
  updateDoc,
  Timestamp,
  getDoc,
} from "firebase/firestore";
import { useAuth } from "./AuthProvider";

/* ========================= Helpers UI ========================= */

function ActionButton({ type = "default", onClick, children, className = "" }) {
  const baseClass =
    "px-2 py-1 rounded-md text-white text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-1 active:scale-[0.98]";
  const colorClass =
    type === "apagar"
      ? "bg-red-600 hover:bg-red-700 focus:ring-red-300"
      : type === "salvar"
      ? "bg-green-600 hover:bg-green-700 focus:ring-green-300"
      : "bg-slate-700 hover:bg-slate-800 focus:ring-slate-400";
  return (
    <button type="button" onClick={onClick} className={`${baseClass} ${colorClass} ${className}`}>
      {children}
    </button>
  );
}

function Modal({ isOpen, onClose, children }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] flex justify-center items-center z-50">
      <div className="bg-white p-6 rounded-2xl shadow-2xl max-w-sm w-full">
        {children}
      </div>
    </div>
  );
}

/* ========================= Helpers de formato ========================= */

function formatarData(data) {
  if (!data) return "-";
  const d = data?.toDate ? data.toDate() : new Date(data);
  return d.toLocaleDateString("pt-PT");
}

function formatarDataInput(data) {
  if (!data) return "";
  const d = data?.toDate ? data.toDate() : new Date(data);
  return d.toISOString().split("T")[0];
}

function parseCSVtoItems(value) {
  if (!value) return [];
  return value
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v !== "")
    .map((preco) => ({ preco }));
}

function itemsToCSV(arr) {
  if (!Array.isArray(arr)) return "";
  return arr.map((x) => x?.preco ?? "").filter(Boolean).join(", ");
}

function calcularPrecoTotal(s) {
  const totalServicos = Array.isArray(s.servicos)
    ? s.servicos.reduce((acc, item) => acc + parseFloat(item.preco || 0), 0)
    : 0;
  const totalProdutos = Array.isArray(s.produtos)
    ? s.produtos.reduce((acc, item) => acc + parseFloat(item.preco || 0), 0)
    : 0;
  return (totalServicos + totalProdutos).toFixed(2);
}

/* ========================= Helpers de template WhatsApp ========================= */

const fmtEUR = (n) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(
    isNaN(+n) ? 0 : +n
  );

function fmtDatePT(d) {
  if (!d) return "";
  const date = d?.toDate ? d.toDate() : new Date(d);
  if (isNaN(date)) return "";
  return date.toLocaleDateString("pt-PT");
}

function calcularPrecoTotalLocal(s) {
  const ts = Array.isArray(s?.servicos)
    ? s.servicos.reduce((a, x) => a + parseFloat(x.preco || 0), 0)
    : 0;
  const tp = Array.isArray(s?.produtos)
    ? s.produtos.reduce((a, x) => a + parseFloat(x.preco || 0), 0)
    : 0;
  return (ts + tp).toFixed(2);
}

function renderTemplate(template, vars) {
  if (!template) return "";
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    key in vars ? String(vars[key]) : `{${key}}`
  );
}

function templateVarsFromService(s) {
  const precoTotal = s?.precoTotal ?? calcularPrecoTotalLocal(s);
  return {
    cliente: s?.cliente ?? "",
    numeroServico: s?.numeroServico ?? "",
    contacto: s?.contacto ?? "",
    marca: s?.marca ?? "",
    modelo: s?.modelo ?? "",
    numeroSerie: s?.numeroSerie ?? "",
    tipoInstrumento: s?.tipoInstrumento ?? "",
    servicoEfetuar: s?.servicoEfetuar ?? "",
    precoTotal: fmtEUR(precoTotal),
    dataEntrada: fmtDatePT(s?.dataEntrada),
    dataEntrega: fmtDatePT(s?.dataEntrega),
    status: s?.status ?? "",
  };
}

/* ========================= Editable Field ========================= */

function EditableField({
  value,
  onSave,
  type = "text",
  placeholder = "",
  className = "",
  title = "Clique para editar",
}) {
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(value ?? "");

  useEffect(() => {
    setVal(value ?? "");
  }, [value]);

  const finish = async () => {
    setEditing(false);
    if ((value ?? "") !== (val ?? "")) {
      await onSave(val);
    }
  };

  const onKeyDown = async (e) => {
    if (e.key === "Enter" && type !== "textarea") {
      e.preventDefault();
      await finish();
    } else if (e.key === "Escape") {
      setVal(value ?? "");
      setEditing(false);
    }
  };

  if (editing) {
    if (type === "date") {
      return (
        <input
          type="date"
          value={val || ""}
          onChange={(e) => setVal(e.target.value)}
          onBlur={finish}
          onKeyDown={onKeyDown}
          className={`w-full border border-slate-300 focus:border-slate-400 px-2 py-1 rounded-md text-sm outline-none focus:ring-2 focus:ring-slate-200 ${className}`}
        />
      );
    }
    if (type === "textarea") {
      return (
        <textarea
          value={val}
          onChange={(e) => setVal(e.target.value)}
          onBlur={finish}
          onKeyDown={onKeyDown}
          rows={3}
          className={`w-full border border-slate-300 focus:border-slate-400 px-2 py-1 rounded-md text-sm outline-none focus:ring-2 focus:ring-slate-200 ${className}`}
        />
      );
    }
    return (
      <input
        autoFocus
        value={val}
        placeholder={placeholder}
        onChange={(e) => setVal(e.target.value)}
        onBlur={finish}
        onKeyDown={onKeyDown}
        className={`w-full border border-slate-300 focus:border-slate-400 px-2 py-1 rounded-md text-sm outline-none focus:ring-2 focus:ring-slate-200 ${className}`}
      />
    );
  }

  return (
    <div
      className={`group cursor-text ${className}`}
      onClick={() => setEditing(true)}
      title={title}
    >
      <span className="inline-block group-hover:bg-slate-100 group-hover:rounded px-1 py-0.5 transition min-h-[1.75rem]">
        {value || "-"}
      </span>
    </div>
  );
}

/* ========================= Card de Serviço ========================= */

function StatusBadge({ status }) {
  const map = {
    "em fila de espera": "bg-slate-600",
    "em manutenção": "bg-orange-600",
    "a aguardar peças": "bg-amber-600",
    "pronto para entrega": "bg-blue-600",
    "entregue": "bg-emerald-600",
  };
  return (
    <span className={`inline-block text-[11px] font-semibold text-white px-2 py-0.5 rounded-full ${map[status] || "bg-slate-600"}`}>
      {status}
    </span>
  );
}

function ServiceCard({
  s,
  onDelete,
  onUpdateField,
  onChangeStatus,
}) {
  const total = calcularPrecoTotal(s);
  const podeApagar = s.status !== "entregue";

  return (
    <div className="bg-white rounded-xl shadow-sm ring-1 ring-slate-200 hover:shadow-md transition flex flex-col">
      {/* Card header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-50 border-b border-slate-200">
        <div className="flex-1 flex flex-col justify-center min-w-[110px]">
          <span className="text-xs text-slate-500 leading-tight mb-1">Nº Serviço</span>
          <EditableField
            value={s.numeroServico}
            onSave={(v) => onUpdateField("numeroServico", v)}
            className="font-semibold"
          />
        </div>
        <div className="flex flex-row items-center gap-2 flex-shrink-0">
          <StatusBadge status={s.status || "em fila de espera"} />
          <select
            className="text-xs border border-slate-300 rounded-md px-2 py-[4px] min-w-[110px] focus:outline-none focus:ring-2 focus:ring-slate-200"
            value={s.status || "em fila de espera"}
            onChange={(e) => onChangeStatus(e.target.value)}
            title="Alterar estado"
          >
            <option value="em fila de espera">Em fila de espera</option>
            <option value="em manutenção">Em manutenção</option>
            <option value="a aguardar peças">A aguardar peças</option>
            <option value="pronto para entrega">Pronto para entrega</option>
            <option value="entregue">Entregue</option>
          </select>
          {podeApagar && (
            <ActionButton
              type="apagar"
              onClick={onDelete}
              className=""
            >
              🗑️
            </ActionButton>
          )}
        </div>
      </div>
      {/* Card Body */}
      <div className="px-4 py-3 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Cliente</div>
            <EditableField value={s.cliente} onSave={(v) => onUpdateField("cliente", v)} />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Contacto</div>
            <EditableField value={s.contacto} onSave={(v) => onUpdateField("contacto", v)} />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Tipo Instrumento</div>
            <EditableField value={s.tipoInstrumento} onSave={(v) => onUpdateField("tipoInstrumento", v)} />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Marca</div>
            <EditableField value={s.marca} onSave={(v) => onUpdateField("marca", v)} />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Modelo</div>
            <EditableField value={s.modelo} onSave={(v) => onUpdateField("modelo", v)} />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Nº Série</div>
            <EditableField value={s.numeroSerie} onSave={(v) => onUpdateField("numeroSerie", v)} />
          </div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-slate-500">Serviço a Efetuar</div>
          <EditableField
            value={s.servicoEfetuar}
            type="textarea"
            onSave={(v) => onUpdateField("servicoEfetuar", v)}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Preços (serviços)</div>
            <EditableField
              value={Array.isArray(s.servicos) ? itemsToCSV(s.servicos) : ""}
              onSave={(v) => onUpdateField("servicos", v)}
              placeholder="ex.: 20, 30, 15"
            />
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Preços (produtos)</div>
            <EditableField
              value={Array.isArray(s.produtos) ? itemsToCSV(s.produtos) : ""}
              onSave={(v) => onUpdateField("produtos", v)}
              placeholder="ex.: 5, 9.50"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 items-end">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Data Entrada</div>
            <EditableField
              value={formatarDataInput(s.dataEntrada)}
              type="date"
              onSave={(v) => onUpdateField("dataEntrada", v)}
            />
            <div className="text-[11px] text-slate-500 mt-1">{formatarData(s.dataEntrada)}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Data Entrega</div>
            <EditableField
              value={formatarDataInput(s.dataEntrega)}
              type="date"
              onSave={(v) => onUpdateField("dataEntrega", v)}
            />
            <div className="text-[11px] text-slate-500 mt-1">{formatarData(s.dataEntrega)}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Preço Total</div>
            <div className="text-xl font-semibold">{total}€</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================= Main ========================= */

export default function HistoricoServicos() {
  const { user } = useAuth();
  const [servicos, setServicos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [serviceToDelete, setServiceToDelete] = useState(null);
  const [isWhatsModalOpen, setIsWhatsModalOpen] = useState(false);
  const [telefoneCliente, setTelefoneCliente] = useState("");
  const [servicoParaWhats, setServicoParaWhats] = useState(null);
  const [mensagemWhatsapp, setMensagemWhatsapp] = useState("");
  const [enviarMensagemWhatsapp, setEnviarMensagemWhatsapp] = useState(false);

  useEffect(() => {
    if (!user) return;
    const fetchConfigData = async () => {
      const empresaRef = doc(db, "empresas", user.uid);
      const empresaDoc = await getDoc(empresaRef);
      if (empresaDoc.exists()) {
        const data = empresaDoc.data();
        setMensagemWhatsapp(data.mensagemWhatsapp || "");
        setEnviarMensagemWhatsapp(data.enviarMensagemWhatsapp || false);
      }
    };
    const q = query(
      collection(db, "empresas", user.uid, "servicos"),
      orderBy("dataEntrada", "desc")
    );
    const unsub = onSnapshot(q, (snapshot) => {
      const lista = [];
      snapshot.forEach((d) => lista.push({ id: d.id, ...d.data() }));
      setServicos(lista);
      setLoading(false);
    });
    fetchConfigData();
    return () => unsub();
  }, [user]);
  const grupos = useMemo(() => {
    const estados = [
      "em fila de espera",
      "em manutenção",
      "a aguardar peças",
      "pronto para entrega",
      "entregue",
    ];
    const base = Object.fromEntries(estados.map((e) => [e, []]));
    for (const s of servicos) {
      const key = s.status || "em fila de espera";
      if (!base[key]) base[key] = [];
      base[key].push(s);
    }
    for (const k of Object.keys(base)) {
      base[k].sort((a, b) => {
        const av = a.dataEntrada?.toDate ? a.dataEntrada.toDate().getTime() : 0;
        const bv = b.dataEntrada?.toDate ? b.dataEntrada.toDate().getTime() : 0;
        return bv - av;
      });
    }
    return base;
  }, [servicos]);
  const apagarServico = async (id) => {
    try {
      const docRef = doc(db, "empresas", user.uid, "servicos", id);
      await deleteDoc(docRef);
      setServicos((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      alert("Erro ao apagar serviço: " + err.message);
    }
  };
  const atualizarStatus = async (servico, novoStatus) => {
    try {
      const docRef = doc(db, "empresas", user.uid, "servicos", servico.id);
      await updateDoc(docRef, { status: novoStatus });
      setServicos((prev) =>
        prev.map((s) => (s.id === servico.id ? { ...s, status: novoStatus } : s))
      );
      if (novoStatus === "pronto para entrega" && enviarMensagemWhatsapp) {
        setTelefoneCliente(servico.contacto || "");
        setServicoParaWhats(servico);
        setIsWhatsModalOpen(true);
      }
    } catch (err) {
      alert("Erro ao atualizar status: " + err.message);
    }
  };
  const salvarCampo = async (servico, field, rawValue) => {
    try {
      const docRef = doc(db, "empresas", user.uid, "servicos", servico.id);
      let valueToPersist = rawValue;
      if (field === "dataEntrada" || field === "dataEntrega") {
        valueToPersist = rawValue ? Timestamp.fromDate(new Date(rawValue)) : null;
      }
      if (field === "servicos" || field === "produtos") {
        valueToPersist = parseCSVtoItems(rawValue?.replace(/€/g, "") || "");
      }
      const atual = servicos.find((x) => x.id === servico.id) || servico;
      const nextServicos =
        field === "servicos"
          ? valueToPersist
          : Array.isArray(atual.servicos)
          ? atual.servicos
          : [];
      const nextProdutos =
        field === "produtos"
          ? valueToPersist
          : Array.isArray(atual.produtos)
          ? atual.produtos
          : [];
      const totalServicos = nextServicos.reduce(
        (acc, x) => acc + parseFloat(x.preco || 0),
        0
      );
      const totalProdutos = nextProdutos.reduce(
        (acc, x) => acc + parseFloat(x.preco || 0),
        0
      );
      const precoTotal = (totalServicos + totalProdutos).toFixed(2);
      const patch =
        field === "servicos" || field === "produtos"
          ? { [field]: valueToPersist, precoTotal }
          : { [field]: valueToPersist };
      await updateDoc(docRef, patch);
      setServicos((prev) =>
        prev.map((s) => {
          if (s.id !== servico.id) return s;
          const updated = {
            ...s,
            [field]:
              field === "servicos" || field === "produtos"
                ? valueToPersist
                : field === "dataEntrada" || field === "dataEntrega"
                ? valueToPersist
                : rawValue,
          };
          if (field === "servicos" || field === "produtos") {
            updated.precoTotal = precoTotal;
          }
          return updated;
        })
      );
    } catch (err) {
      alert("Erro ao salvar: " + err.message);
    }
  };
  if (loading) return <p>Carregando histórico de serviços...</p>;
  if (servicos.length === 0) return <p>Nenhum serviço registrado ainda.</p>;
  const colOrder = [
    "em fila de espera",
    "em manutenção",
    "a aguardar peças",
    "pronto para entrega",
    "entregue",
  ];
  const colColors = {
    "em fila de espera": "border-slate-300",
    "em manutenção": "border-orange-300",
    "a aguardar peças": "border-amber-300",
    "pronto para entrega": "border-blue-300",
    "entregue": "border-emerald-300",
  };
  return (
    <div className="w-full max-w-full mx-auto px-4 mt-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-800">Histórico de Serviços</h2>
        <span className="text-xs text-slate-500">{servicos.length} registo(s)</span>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {colOrder.map((estado) => (
          <div
            key={estado}
            className={`rounded-2xl bg-slate-50 ring-1 ring-slate-200 p-3 ${colColors[estado]} border`}
          >
            <div className="px-1 pb-2 flex items-center justify-between">
              <div className="font-semibold text-slate-700">{estado}</div>
              <div className="text-[11px] text-slate-500">
                {(grupos[estado] || []).length} item(ns)
              </div>
            </div>
            <div className="space-y-3">
              {(grupos[estado] || []).map((s) => (
                <ServiceCard
                  key={s.id}
                  s={s}
                  onDelete={() => {
                    setServiceToDelete(s.id);
                    setIsDeleteModalOpen(true);
                  }}
                  onUpdateField={(field, v) => salvarCampo(s, field, v)}
                  onChangeStatus={(novo) => atualizarStatus(s, novo)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <Modal isOpen={isWhatsModalOpen} onClose={() => setIsWhatsModalOpen(false)}>
        <h2 className="text-lg font-semibold mb-2">Enviar Notificação via WhatsApp</h2>
        <p className="mb-5 text-slate-600">
          Deseja enviar uma mensagem ao cliente ({telefoneCliente}) a informar que o serviço está
          pronto para entrega?
        </p>
        <div className="flex justify-end gap-3">
          <ActionButton onClick={() => setIsWhatsModalOpen(false)}>Cancelar</ActionButton>
          <ActionButton
            type="salvar"
            onClick={() => {
              const mensagem = renderTemplate(
                mensagemWhatsapp,
                templateVarsFromService(servicoParaWhats)
              );
              const whatsappUrl = `https://wa.me/${telefoneCliente}?text=${encodeURIComponent(
                mensagem
              )}`;
              window.open(whatsappUrl, "_blank");
              setIsWhatsModalOpen(false);
            }}
          >
            Confirmar
          </ActionButton>
        </div>
      </Modal>
      <Modal isOpen={isDeleteModalOpen} onClose={() => setIsDeleteModalOpen(false)}>
        <h2 className="text-lg font-semibold mb-2">Confirmar Exclusão</h2>
        <p className="mb-5 text-slate-600">Tem certeza de que deseja apagar este serviço?</p>
        <div className="flex justify-end gap-3">
          <ActionButton onClick={() => setIsDeleteModalOpen(false)}>Cancelar</ActionButton>
          <ActionButton
            type="apagar"
            onClick={() => {
              if (serviceToDelete) apagarServico(serviceToDelete);
              setIsDeleteModalOpen(false);
            }}
          >
            Confirmar
          </ActionButton>
        </div>
      </Modal>
    </div>
  );
}
