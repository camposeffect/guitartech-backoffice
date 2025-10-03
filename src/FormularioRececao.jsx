import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { jsPDF } from "jspdf";
import useCompanyData from "./UseCompanyData";
import { db, auth, storage, firebaseApp } from "@guitartech/firebase";
import {
  collection,
  addDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  doc,
  setDoc,
  orderBy,
  limit,
  startAt,
  endAt,
  deleteDoc,
  runTransaction,
  getDoc,
} from "firebase/firestore";
import { useAuth } from "./AuthProvider";


/* ================= NOVO BLOCO PARA O Nº SERVIÇO AUTOINCREMENTAL =================== */
const SERVICE_PREFIX = "S";
const START_NUMBER = 52;

function getServiceNumber(yearYY, nextNum) {
  return `${SERVICE_PREFIX}${yearYY}${String(nextNum).padStart(5, "0")}`;
}

async function fetchNextServiceNumber(uid) {
  const thisYear = new Date().getFullYear() % 100; // Ex: 25, 26, etc.
  const serviceCol = collection(db, "empresas", uid, "servicos");
  const snap = await getDocs(
    query(serviceCol, orderBy("numeroServico", "desc"), limit(1))
  );
  let nextNum = START_NUMBER;
  if (!snap.empty) {
    const doc = snap.docs[0].data();
    const match = /^S\d{2}(\d+)$/.exec(doc.numeroServico);
    if (match && match[1]) {
      nextNum = parseInt(match[1], 10) + 1;
    }
  }
  return getServiceNumber(thisYear, nextNum);
}
/* ============================================================================= */


function ModalConfirm({ open, title, message, confirmText = "Confirmar", cancelText = "Cancelar", onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center">
      <div className="bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200 w-full max-w-sm p-6">
        <h3 className="text-lg font-semibold text-slate-800 mb-2">{title}</h3>
        <p className="text-slate-600 mb-5">{message}</p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-2 rounded-md text-sm bg-slate-100 hover:bg-slate-200 text-slate-700"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3 py-2 rounded-md text-sm bg-red-600 hover:bg-red-700 text-white"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}


function SectionCard({ title, children, className = "" }) {
  return (
    <section className={`bg-white rounded-2xl ring-1 ring-slate-200 shadow-sm ${className}`}>
      <div className="px-5 py-4 border-b border-slate-200">
        <h2 className="text-base font-semibold text-slate-800">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Dropdown({ children, style }) {
  return (
    <ul
      className="bg-white border border-gray-300 w-full max-h-56 overflow-auto rounded-md shadow-lg z-[9999]"
      style={style}
    >
      {children}
    </ul>
  );
}

function SuggestionItem({ onMouseDown, children }) {
  return (
    <li
      className="px-3 py-2 cursor-pointer hover:bg-blue-50"
      onMouseDown={onMouseDown}
    >
      {children}
    </li>
  );
}

function PortalDropdown({ anchorEl, open, children }) {
  const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

  useEffect(() => {
    if (!open) return;

    const update = () => {
      if (!anchorEl) return;
      const r = anchorEl.getBoundingClientRect();
      setPos({
        top: r.bottom,
        left: r.left,
        width: r.width,
      });
    };

    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);

    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [anchorEl, open]);

  if (!open || !anchorEl) return null;

  return createPortal(
    <Dropdown
      style={{
        position: "fixed",
        top: pos.top,
        left: pos.left,
        width: pos.width,
      }}
    >
      {children}
    </Dropdown>,
    document.body
  );
}

const sanitizeId = (s) =>
  (s || "")
    .trim()
    .toLowerCase()
    .replace(/[.#$/\[\]\/]/g, "_");

const norm = (s) => (s || "").trim().toLowerCase();

const getCatalogCollectionPath = (uid, tipo) =>
  ["empresas", uid, tipo === "servicos" ? "catalogoServicos" : "catalogoProdutos"];

async function upsertCatalogItem({ uid, tipo, descricao, preco }) {
  const desc = (descricao || "").trim();
  if (!uid || !desc) return;
  const termo = norm(desc);
  const id = sanitizeId(termo);
  const ref = doc(db, ...getCatalogCollectionPath(uid, tipo), id);
  await setDoc(
    ref,
    {
      descricao: desc,
      termo,
      ultimoPreco: (preco ?? "").toString(),
      atualizadoEm: serverTimestamp(),
    },
    { merge: true }
  );
}

async function deleteCatalogItem({ uid, tipo, descricao }) {
  const desc = (descricao || "").trim();
  if (!uid || !desc) return;
  const termo = norm(desc);
  const id = sanitizeId(termo);
  const ref = doc(db, ...getCatalogCollectionPath(uid, tipo), id);
  await deleteDoc(ref);
}

async function fetchSuggestions({ uid, tipo, texto }) {
  const t = norm(texto || "");
  if (!uid || !t) return [];
  const base = collection(db, ...getCatalogCollectionPath(uid, tipo));
  const qy = query(base, orderBy("termo"), startAt(t), endAt(t + "\uf8ff"), limit(10));
  const snap = await getDocs(qy);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

async function fetchRecentSuggestions({ uid, tipo }) {
  if (!uid) return [];
  const base = collection(db, ...getCatalogCollectionPath(uid, tipo));
  const qy = query(base, orderBy("atualizadoEm", "desc"), limit(10));
  const snap = await getDocs(qy);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

const CODIGO_PREFIX = "VT";
const PAD = 5;

function formatCodigo(n) {
  return `${CODIGO_PREFIX}${String(n).padStart(PAD, "0")}`;
}

async function ensureClienteCodigo({ uid, clienteId }) {
  if (!uid || !clienteId) return null;
  const metaRef = doc(db, "empresas", uid, "config", "clientesMeta");
  const cliRef = doc(db, "empresas", uid, "clientes", clienteId);
  try {
    const codigo = await runTransaction(db, async (tx) => {
      const cliSnap = await tx.get(cliRef);
      if (!cliSnap.exists()) return null;
      const current = cliSnap.data().codigo;
      if (current) return current;
      const metaSnap = await tx.get(metaRef);
      let nextCodigo = 1;
      if (metaSnap.exists()) {
        const data = metaSnap.data() || {};
        nextCodigo = data.nextCodigo || 1;
        tx.update(metaRef, {
          nextCodigo: nextCodigo + 1,
          atualizadoEm: serverTimestamp(),
        });
      } else {
        nextCodigo = 1;
        tx.set(metaRef, {
          prefix: CODIGO_PREFIX,
          nextCodigo: 2,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
        });
      }
      const novoCodigo = formatCodigo(nextCodigo);
      tx.update(cliRef, { codigo: novoCodigo });
      return novoCodigo;
    });
    return codigo;
  } catch (_err) {
    try {
      const qy = query(
        collection(db, "empresas", uid, "clientes"),
        orderBy("codigo", "desc"),
        limit(1)
      );
      const snap = await getDocs(qy);
      let next = 1;
      if (!snap.empty) {
        const top = snap.docs[0].data().codigo;
        if (typeof top === "string" && top.startsWith(CODIGO_PREFIX)) {
          const n = parseInt(top.slice(CODIGO_PREFIX.length), 10);
          if (!isNaN(n)) next = n + 1;
        }
      }
      const novo = formatCodigo(next);
      await setDoc(cliRef, { codigo: novo }, { merge: true });
      return novo;
    } catch {
      return null;
    }
  }
}

function LinhaItem({
  uid,
  tipo, // "servicos" | "produtos"
  idx,
  item, // {descricao, preco}
  onDescricaoChange,
  onPrecoChange,
  onRemover,
  showRemove,
}) {
  const [open, setOpen] = useState(false);
  const [loadingSug, setLoadingSug] = useState(false);
  const [sugs, setSugs] = useState([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmSugOpen, setConfirmSugOpen] = useState(false);
  const [sugToDelete, setSugToDelete] = useState(null);

  const inputRef = useRef(null);

  const debounce = (fn, ms) => {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
  };

  const debouncedFetch = useMemo(
    () =>
      debounce(async (texto) => {
        const q = (texto || "").trim();
        if (!q) {
          setSugs([]);
          return;
        }
        setLoadingSug(true);
        try {
          const res = await fetchSuggestions({ uid, tipo, texto });
          setSugs(res);
        } catch {
          setSugs([]);
        } finally {
          setLoadingSug(false);
        }
      }, 180),
    [uid, tipo]
  );

  const handleFocusDescricao = async () => {
    setOpen(true);
    const q = (item.descricao || "").trim();
    setLoadingSug(true);
    try {
      const res = q
        ? await fetchSuggestions({ uid, tipo, texto: q })
        : await fetchRecentSuggestions({ uid, tipo });
      setSugs(res);
    } catch {
      setSugs([]);
    } finally {
      setLoadingSug(false);
    }
  };

  const handleChangeDescricao = (v) => {
    onDescricaoChange(v);
    setOpen(true);
    debouncedFetch(v);
  };

  const pickSuggestion = async (sug) => {
    onDescricaoChange(sug.descricao || "");
    if (sug.ultimoPreco) {
      onPrecoChange(sug.ultimoPreco);
    }
    await upsertCatalogItem({
      uid,
      tipo,
      descricao: sug.descricao,
      preco: sug.ultimoPreco || item.preco || "",
    });
    setOpen(false);
  };

  const onBlurDescricao = () => {
    setTimeout(() => setOpen(false), 120);
  };

  const onBlurPreco = async () => {
    if ((item.descricao || "").trim()) {
      await upsertCatalogItem({
        uid,
        tipo,
        descricao: item.descricao,
        preco: item.preco,
      });
    }
  };

  const askDeleteSuggestion = (sug, e) => {
    e.preventDefault();
    e.stopPropagation();
    setSugToDelete(sug);
    setConfirmSugOpen(true);
  };

  const confirmDeleteSuggestion = async () => {
    if (sugToDelete) {
      await deleteCatalogItem({ uid, tipo, descricao: sugToDelete.descricao });
      setConfirmSugOpen(false);
      setSugToDelete(null);
      const q = (item.descricao || "").trim();
      try {
        const res = q
          ? await fetchSuggestions({ uid, tipo, texto: q })
          : await fetchRecentSuggestions({ uid, tipo });
        setSugs(res);
      } catch {
        setSugs([]);
      }
    }
  };

  const showDropdown =
    open && ((item.descricao || "").trim().length > 0 || sugs.length > 0 || loadingSug);

  return (
    <div className="flex gap-3 mb-3 items-center relative">
      <div className="flex-2 w-full">
        <input
          ref={inputRef}
          placeholder="Descrição"
          value={item.descricao}
          onChange={(e) => handleChangeDescricao(e.target.value)}
          onFocus={handleFocusDescricao}
          onBlur={onBlurDescricao}
          className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          autoComplete="off"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
        />

        <PortalDropdown anchorEl={inputRef.current} open={showDropdown}>
          {loadingSug && (
            <li className="px-3 py-2 text-sm text-gray-500">A carregar…</li>
          )}
          {!loadingSug && sugs.length === 0 && (
            <li className="px-3 py-2 text-sm text-gray-500">Sem sugestões</li>
          )}
          {sugs.map((sug) => (
            <SuggestionItem key={sug.id} onMouseDown={() => pickSuggestion(sug)}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1">
                  <span>{sug.descricao}</span>
                  {sug.ultimoPreco && (
                    <span className="text-xs text-gray-500 ml-2">
                      Último: {sug.ultimoPreco}€
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  title="Apagar do histórico"
                  className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-slate-300 text-slate-600 hover:bg-red-50 hover:border-red-300 hover:text-red-700 transition"
                  onMouseDown={(e) => askDeleteSuggestion(sug, e)}
                >
                  ×
                </button>
              </div>
            </SuggestionItem>
          ))}
        </PortalDropdown>
      </div>

      <input
        placeholder="Preço"
        value={item.preco}
        type="number"
        step="0.01"
        onChange={(e) => onPrecoChange(e.target.value)}
        onBlur={onBlurPreco}
        className="flex-1 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        autoComplete="off"
        spellCheck={false}
      />

      {showRemove && (
        <>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            title="Apagar linha"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-300 text-slate-600 hover:bg-red-50 hover:border-red-300 hover:text-red-700 transition"
          >
            ×
          </button>
          <ModalConfirm
            open={confirmOpen}
            title="Apagar item?"
            message={`Tens a certeza que queres remover este ${tipo === "servicos" ? "serviço" : "produto"} desta ficha?`}
            confirmText="Apagar"
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => {
              setConfirmOpen(false);
              onRemover();
            }}
          />
        </>
      )}

      <ModalConfirm
        open={confirmSugOpen}
        title="Apagar do histórico?"
        message={`Remover "${sugToDelete?.descricao || ""}" do catálogo de ${tipo}?`}
        confirmText="Apagar"
        onCancel={() => setConfirmSugOpen(false)}
        onConfirm={confirmDeleteSuggestion}
      />
    </div>
  );
}


export default function FormularioRececao() {
  const { user } = useAuth(); // empresa autenticada
  const company = useCompanyData();

  const todayISO = useMemo(() => new Date().toISOString().split("T")[0], []);
  const pdfFromClickRef = useRef(false); // evita gerar 2x (clique + submit)

  // Estado do formulário
  const [form, setForm] = useState({
    cliente: "",
    contacto: "",
    tipoInstrumento: "",
    numeroServico: "",
    marca: "",
    modelo: "",
    numeroSerie: "",
    servicoEfetuar: "",
    servicos: [{ descricao: "", preco: "" }],
    produtos: [{ descricao: "", preco: "" }],
    dataEntrada: todayISO, // default: hoje
    status: "em fila de espera",
  });

  // código do cliente selecionado (visível no UI)
  const [clienteCodigo, setClienteCodigo] = useState("");

  // Para dropdown de clientes/instrumentos
  const [clientes, setClientes] = useState([]);
  const [clienteInput, setClienteInput] = useState("");
  const [mostrarDropdown, setMostrarDropdown] = useState(false);
  const [instrumentosDoCliente, setInstrumentosDoCliente] = useState([]);
  const [instrumentoSelecionado, setInstrumentoSelecionado] = useState("novo");

  // ======== AUTOPREENCHIMENTO DO NÚMERO DE SERVIÇO ==========
  useEffect(() => {
    if (!user?.uid) return;
    if (!!form.numeroServico) return;
    fetchNextServiceNumber(user.uid).then((num) =>
      setForm((prev) => ({ ...prev, numeroServico: num }))
    );
    // eslint-disable-next-line
  }, [user?.uid]);
  // ===========================================================

  // Carregar clientes da empresa
  useEffect(() => {
    if (!user?.uid) return;
    const load = async () => {
      const snap = await getDocs(query(collection(db, "empresas", user.uid, "clientes")));
      setClientes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    };
    load();
  }, [user?.uid]);

  // Carregar instrumentos do cliente selecionado
  useEffect(() => {
    const loadInstr = async () => {
      setInstrumentosDoCliente([]);
      setInstrumentoSelecionado("novo");
      const c = clientes.find((c) => c.nome === form.cliente);
      if (!c) return;
      const snap = await getDocs(
        collection(db, "empresas", user.uid, "clientes", c.id, "instrumentos")
      );
      setInstrumentosDoCliente(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    };
    loadInstr();
  }, [form.cliente, clientes, user?.uid]);

  const atualizarCampo = (e) => {
    const { name, value } = e.target;
    if (name === "cliente") {
      setClienteInput(value);
      setMostrarDropdown(true);
      setForm((prev) => ({ ...prev, cliente: value, contacto: "" }));
      setClienteCodigo(""); // limpo o badge se estás a escrever um novo
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  const selecionarCliente = async (c) => {
    setForm((prev) => ({ ...prev, cliente: c.nome, contacto: c.contacto || "" }));
    setClienteInput(c.nome);
    setMostrarDropdown(false);

    // Backfill de código caso falte (sem rebentar o fluxo)
    const codigo = c.codigo || (await ensureClienteCodigo({ uid: user?.uid, clienteId: c.id }));
    setClienteCodigo(codigo || "");
    setClientes((prev) => prev.map((x) => (x.id === c.id ? { ...x, codigo } : x)));
  };

  const handleInstrumentoSelecao = (val) => {
    setInstrumentoSelecionado(val);
    if (val !== "novo") {
      const inst = instrumentosDoCliente.find((i) => i.id === val);
      setForm((prev) => ({
        ...prev,
        tipoInstrumento: inst.tipoInstrumento,
        marca: inst.marca,
        modelo: inst.modelo,
        numeroSerie: inst.numeroSerie,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        tipoInstrumento: "",
        marca: "",
        modelo: "",
        numeroSerie: "",
      }));
    }
  };

  /** Cria cliente (se não existir) e garante código VT; devolve id */
  const verificarOuCriarCliente = async (nome, contacto) => {
    const ref = collection(db, "empresas", user.uid, "clientes");
    const snap = await getDocs(
      query(ref, where("nome", "==", nome), where("contacto", "==", contacto))
    );

    if (!snap.empty) {
      const id = snap.docs[0].id;
      await ensureClienteCodigo({ uid: user.uid, clienteId: id });
      return id;
    }

    const docRef = await addDoc(ref, {
      nome,
      contacto,
      uid: user.uid,
      criadoEm: serverTimestamp(),
    });

    await ensureClienteCodigo({ uid: user.uid, clienteId: docRef.id });
    return docRef.id;
  };

  const guardarInstrumentoParaCliente = async (cid, inst) => {
    await addDoc(
      collection(db, "empresas", user.uid, "clientes", cid, "instrumentos"),
      inst
    );
  };

  const guardarNoHistorico = async (clienteId, clienteData) => {
    const totServ = form.servicos.reduce(
      (a, s) => a + parseFloat(s.preco || 0),
      0
    );
    const totProd = form.produtos.reduce(
      (a, p) => a + parseFloat(p.preco || 0),
      0
    );
    const precoTotal = totServ + totProd;

    await addDoc(collection(db, "empresas", user.uid, "servicos"), {
      ...form,
      clienteId,
      clienteAuthUid: clienteData?.authUid || null,
      clienteCodigo: clienteData?.codigo || clienteData?.codigoCliente || null,
      instrumentoId: instrumentoSelecionado !== "novo" ? instrumentoSelecionado : null,
      dataEntrada: form.dataEntrada ? new Date(form.dataEntrada) : null,
      precoTotal,
      criadoEm: serverTimestamp(),
    });
  };

  const gerarPDFRececao = async () => {
    if (!company) {
      alert("A carregar dados da empresa...");
      return;
    }

    const docPDF = new jsPDF();
    docPDF.setFillColor(230, 230, 230);
    docPDF.rect(0, 0, 210, 50, "F");

    if (company.logoBase64) {
      try {
        docPDF.addImage(company.logoBase64, "PNG", 15, 10, 70, 25);
      } catch {
      }
    }

    const direita = 195;
    docPDF.setFont("helvetica", "bold").setFontSize(14);
    if (company.nomeEmpresa) docPDF.text(company.nomeEmpresa, direita, 15, { align: "right" });

    docPDF.setFont("helvetica", "").setFontSize(11);
    let linhaY = 22;
    if (company.morada) {
      docPDF.text(company.morada, direita, linhaY, { align: "right" });
      linhaY += 5;
    }
    const local = `${company.codigoPostal || ""} ${company.localidade || ""}`.trim();
    if (local) {
      docPDF.text(local, direita, linhaY, { align: "right" });
      linhaY += 5;
    }
    if (company.contacto) {
      docPDF.text(`Telefone: ${company.contacto}`, direita, linhaY, { align: "right" });
      linhaY += 5;
    }
    if (company.email) {
      docPDF.text(`Email: ${company.email}`, direita, linhaY, { align: "right" });
      linhaY += 5;
    }
    if (company.nif) {
      docPDF.text(`NIF: ${company.nif}`, direita, linhaY, { align: "right" });
    }

    docPDF.setFontSize(16).setFont("helvetica", "bold");
    try {
      docPDF.text("Ficha de Receção de Instrumento", 105, 60, { align: "center" });
    } catch {
      docPDF.text("Ficha de Receção de Instrumento", 105, 60, null, null, "center");
    }

    const camposRececao = {
      cliente: "Cliente",
      numeroServico: "Número de Serviço",
      tipoInstrumento: "Instrumento",
      marca: "Marca",
      modelo: "Modelo",
      numeroSerie: "Número de Série",
      servicoEfetuar: "Serviço a Efetuar",
      dataEntrada: "Data de Entrada",
      servicos: "Serviços",
      produtos: "Produtos",
      precoTotal: "Preço Total",
    };

    let y = 75;
    docPDF.setFontSize(12);
    Object.entries(camposRececao).forEach(([key, label]) => {
      let valor = form[key] || "-";
      if (key === "servicos") {
        valor = form.servicos.map((s) => `${s.descricao} - ${s.preco}€`).join(", ");
      }
      if (key === "produtos") {
        valor = form.produtos.map((p) => `${p.descricao} - ${p.preco}€`).join(", ");
      }
      if (key === "precoTotal") {
        const totServ = form.servicos.reduce(
          (a, s) => a + parseFloat(s.preco || 0),
          0
        );
        const totProd = form.produtos.reduce(
          (a, p) => a + parseFloat(p.preco || 0),
          0
        );
        valor = `${(totServ + totProd).toFixed(2)}€`;
      }

      docPDF.setFont("helvetica", "bold").text(`${label}:`, 20, y);
      docPDF.setFont("helvetica", "");
      const linhas = docPDF.splitTextToSize(valor, 140);
      linhas.forEach((l, i) => docPDF.text(l, 65, y + i * 7));
      y += linhas.length * 7 + 3;
    });

    y += 15;
    docPDF.setFontSize(10).setTextColor(150);
    docPDF.text(
      "Preço dos serviços sem IVA incluído. O preço indicado é uma previsão, podendo ser necessário ajustes.",
      20,
      y
    );

    docPDF.setDrawColor(150);
    docPDF.line(20, 280, 190, 280);
    docPDF.setFontSize(10).setTextColor(120);
    docPDF.save(`rececao_${(form.cliente || "").replace(/\s+/g, "_")}.pdf`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const cid = await verificarOuCriarCliente(form.cliente, form.contacto);

      if (instrumentoSelecionado === "novo") {
        await guardarInstrumentoParaCliente(cid, {
          tipoInstrumento: form.tipoInstrumento,
          marca: form.marca,
          modelo: form.modelo,
          numeroSerie: form.numeroSerie,
        });
      }

      if (user?.uid) {
        const ops = [];
        for (const s of form.servicos) {
          if ((s.descricao || "").trim()) {
            ops.push(
              upsertCatalogItem({
                uid: user.uid,
                tipo: "servicos",
                descricao: s.descricao,
                preco: s.preco,
              })
            );
          }
        }
        for (const p of form.produtos) {
          if ((p.descricao || "").trim()) {
            ops.push(
              upsertCatalogItem({
                uid: user.uid,
                tipo: "produtos",
                descricao: p.descricao,
                preco: p.preco,
              })
            );
          }
        }
        await Promise.all(ops);
      }

      const cSnap = await getDoc(doc(db, "empresas", user.uid, "clientes", cid));
      const clienteData = cSnap.exists() ? cSnap.data() : {};

      await guardarNoHistorico(cid, clienteData);

      if (!pdfFromClickRef.current) {
        await gerarPDFRececao();
      }
      pdfFromClickRef.current = false;

      alert("Cliente, instrumento e histórico salvos com sucesso!");
    } catch (err) {
      alert("Erro ao processar: " + err.message);
    }
  };

  const clientesFiltrados = clientes.filter((c) =>
    c.nome.toLowerCase().includes(clienteInput.toLowerCase())
  );

  const atualizarItem = (tipo, idx, field, v) => {
    setForm((prev) => ({
      ...prev,
      [tipo]: prev[tipo].map((it, i) =>
        i === idx ? { ...it, [field]: v } : it
      ),
    }));
  };

  const adicionarItem = (tipo) => {
    setForm((prev) => ({
      ...prev,
      [tipo]: [...prev[tipo], { descricao: "", preco: "" }],
    }));
  };

  const removerItem = (tipo, idx) => {
    setForm((prev) => {
      const arr = [...prev[tipo]];
      arr.splice(idx, 1);
      return { ...prev, [tipo]: arr };
    });
  };

  return (
    <div className="max-w-4xl mx-auto p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 text-center">Receção de Instrumento</h1>
      </div>

      <form id="form-rececao" onSubmit={handleSubmit}>
        <div className="space-y-6">
          <SectionCard title="Cliente">
            <div className="flex flex-col relative">
              <label className="mb-2 font-medium text-gray-700">Cliente</label>
              <input
                name="cliente"
                value={clienteInput}
                onChange={atualizarCampo}
                onFocus={() => setMostrarDropdown(true)}
                onBlur={() => setTimeout(() => setMostrarDropdown(false), 150)}
                className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="Digite ou selecione cliente"
                autoComplete="off"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
              />
              {clienteCodigo && (
                <div className="mt-2 text-sm">
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 text-slate-700 px-2 py-1 ring-1 ring-slate-200">
                    Código: <strong>{clienteCodigo}</strong>
                  </span>
                </div>
              )}
              <div className="absolute left-0 right-0 top-[4.75rem]">
                {mostrarDropdown && clientesFiltrados.length > 0 && (
                  <ul className="bg-white border border-gray-300 w-full max-h-56 overflow-auto rounded-md shadow-lg z-30">
                    {clientesFiltrados.map((c) => (
                      <SuggestionItem key={c.id} onMouseDown={() => selecionarCliente(c)}>
                        {c.nome}
                        {c.contacto && ` - ${c.contacto}`}
                        {c.codigo && (
                          <span className="text-xs text-slate-500 ml-2">({c.codigo})</span>
                        )}
                      </SuggestionItem>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="flex flex-col mt-4">
              <label className="mb-2 font-medium text-gray-700">Contacto</label>
              <input
                name="contacto"
                value={form.contacto}
                onChange={atualizarCampo}
                className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="Telefone ou email"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </SectionCard>

          <SectionCard title="Instrumento">
            {instrumentosDoCliente.length > 0 && (
              <div className="flex flex-col">
                <label className="mb-2 font-medium text-gray-700">Instrumento do cliente</label>
                <select
                  value={instrumentoSelecionado}
                  onChange={(e) => handleInstrumentoSelecao(e.target.value)}
                  className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                >
                  <option value="novo">➡️ Novo instrumento</option>
                  {instrumentosDoCliente.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.tipoInstrumento} — {inst.marca} {inst.modelo} ({inst.numeroSerie})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
              {["tipoInstrumento", "numeroServico", "marca", "modelo", "numeroSerie"].map((name) => (
                <div key={name} className="flex flex-col">
                  <label className="mb-2 font-medium text-gray-700">
                    {{
                      tipoInstrumento: "Tipo de Instrumento",
                      numeroServico: "Número de Serviço",
                      numeroSerie: "Número de Série",
                    }[name] || name.charAt(0).toUpperCase() + name.slice(1)}
                  </label>
                  <input
                    name={name}
                    value={form[name]}
                    onChange={atualizarCampo}
                    className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-col mt-4">
              <label className="mb-2 font-medium text-gray-700">Serviço a Efetuar</label>
              <textarea
                name="servicoEfetuar"
                value={form.servicoEfetuar}
                onChange={atualizarCampo}
                rows={3}
                className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </SectionCard>

          <SectionCard title="Serviços">
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {form.servicos.map((s, i) => (
                <LinhaItem
                  key={`serv-${i}`}
                  uid={user?.uid}
                  tipo="servicos"
                  idx={i}
                  item={s}
                  onDescricaoChange={(v) => atualizarItem("servicos", i, "descricao", v)}
                  onPrecoChange={(v) => atualizarItem("servicos", i, "preco", v)}
                  onRemover={() => removerItem("servicos", i)}
                  showRemove={form.servicos.length > 1}
                />
              ))}
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => adicionarItem("servicos")}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm"
              >
                Adicionar serviço
              </button>
            </div>
          </SectionCard>

          <SectionCard title="Produtos">
            <div className="space-y-3 max-h-96 overflow-y-auto">
              {form.produtos.map((p, i) => (
                <LinhaItem
                  key={`prod-${i}`}
                  uid={user?.uid}
                  tipo="produtos"
                  idx={i}
                  item={p}
                  onDescricaoChange={(v) => atualizarItem("produtos", i, "descricao", v)}
                  onPrecoChange={(v) => atualizarItem("produtos", i, "preco", v)}
                  onRemover={() => removerItem("produtos", i)}
                  showRemove={form.produtos.length > 1}
                />
              ))}
            </div>
            <div className="mt-3">
              <button
                type="button"
                onClick={() => adicionarItem("produtos")}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm"
              >
                Adicionar produto
              </button>
            </div>
          </SectionCard>

          <SectionCard title="Data de Entrada">
            <div className="flex flex-col">
              <label className="mb-2 font-medium text-gray-700">Data de Entrada</label>
              <input
                type="date"
                name="dataEntrada"
                value={form.dataEntrada}
                onChange={atualizarCampo}
                className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                autoComplete="off"
              />
            </div>
          </SectionCard>

          <div className="sticky bottom-4">
            <button
              type="submit"
              onClick={() => {
                pdfFromClickRef.current = true;
                gerarPDFRececao().catch(() => {});
              }}
              className="w-full bg-blue-600 text-white font-semibold py-3 rounded-xl shadow-md hover:bg-blue-700"
            >
              Guardar e Gerar PDF
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
