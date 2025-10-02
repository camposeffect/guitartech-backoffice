import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { jsPDF } from "jspdf";
import useCompanyData from "./UseCompanyData";
import { db } from "@guitartech/firebase";
import {
  collection,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
  arrayUnion,
  orderBy,
  limit,
} from "firebase/firestore";

/* ====== Helpers visuais ====== */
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

/* ========== Hook debounce ========== */
const useDebounce = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);
  return debouncedValue;
};

/* ========== Formulário de Entrega ========== */
export default function FormularioEntrega() {
  const [formEntrega, setFormEntrega] = useState({
    cliente: "",
    numeroServico: "",
    tipoInstrumento: "",
    marca: "",
    modelo: "",
    numeroSerie: "",
    servicoEfetuado: "",
    upgrades: "",
    outros: "",
    cordasAplicadas: "",
    afinacao: "",
    acao12LowE: "",
    acao12HighE: "",
    acao1Fret: "",
    alturaPickups: "",
    dataEntrega: "",
  });

  const [isServicoEntregue, setIsServicoEntregue] = useState(false);
  const company = useCompanyData();

  // Dropdown de serviços não entregues:
  const [servicosDropdown, setServicosDropdown] = useState([]);
  const [servDropdownOpen, setServDropdownOpen] = useState(false);
  const numeroServicoInputRef = useRef(null);

  // Carregar serviços "não entregues" para dropdown
  useEffect(() => {
    const fetchServicosPendentes = async () => {
      if (!company?.userUid) return;
      const servCol = collection(db, "empresas", company.userUid, "servicos");
      const q = query(servCol, where("status", "!=", "entregue"), orderBy("status"), limit(50));
      const snap = await getDocs(q);
      setServicosDropdown(
        snap.docs
          .filter((doc) => doc.data().status !== "entregue")
          .map((doc) => ({
            id: doc.id,
            numeroServico: doc.data().numeroServico,
            cliente: doc.data().cliente,
            tipoInstrumento: doc.data().tipoInstrumento || "",
            marca: doc.data().marca || "",
            modelo: doc.data().modelo || "",
            numeroSerie: doc.data().numeroSerie || "",
            servicoEfetuar: doc.data().servicoEfetuar || "",
          }))
      );
    };
    fetchServicosPendentes();
  }, [company?.userUid]);

  // Autopreencher campos ao selecionar serviço (pelo dropdown ou digitar)
  const debouncedNumeroServico = useDebounce(formEntrega.numeroServico, 500);
  useEffect(() => {
    const fetchServico = async () => {
      const num = debouncedNumeroServico.trim();
      if (!num || !company?.userUid) return;
      const servRef = collection(db, "empresas", company.userUid, "servicos");
      const q = query(servRef, where("numeroServico", "==", num));
      const snaps = await getDocs(q);
      if (!snaps.empty) {
        const data = snaps.docs[0].data();
        if (data.status === "entregue") {
          setIsServicoEntregue(true);
          alert("Este serviço já está marcado como 'Entregue' e não pode ser editado.");
        } else {
          setIsServicoEntregue(false);
          setFormEntrega((prev) => ({
            ...prev,
            cliente: data.cliente || prev.cliente,
            tipoInstrumento: data.tipoInstrumento || prev.tipoInstrumento,
            marca: data.marca || prev.marca,
            modelo: data.modelo || prev.modelo,
            numeroSerie: data.numeroSerie || prev.numeroSerie,
            servicoEfetuado: data.servicoEfetuar || prev.servicoEfetuado,
          }));
        }
      }
    };
    fetchServico();
  }, [debouncedNumeroServico, company]);

  // Atualiza o campo e fecha dropdown
  const atualizarCampo = (e) => {
    const { name, value } = e.target;
    setFormEntrega((prev) => ({ ...prev, [name]: value }));
    if (name === "numeroServico") {
      setServDropdownOpen(true);
    }
  };

  // Seleciona serviço do dropdown
  const selecionarServico = (serv) => {
    setFormEntrega((prev) => ({
      ...prev,
      numeroServico: serv.numeroServico,
      cliente: serv.cliente,
      tipoInstrumento: serv.tipoInstrumento,
      marca: serv.marca,
      modelo: serv.modelo,
      numeroSerie: serv.numeroSerie,
      servicoEfetuado: serv.servicoEfetuar,
    }));
    setServDropdownOpen(false);
  };

  // PDF e Firestore iguais ao original
  const guardarSetupNoInstrumento = async () => {
    try {
      if (!formEntrega.numeroSerie) {
        alert("Número de série é obrigatório.");
        return false;
      }
      if (!company || !company.userUid) {
        alert("Dados da empresa não encontrados.");
        return false;
      }
      const clientesRef = collection(db, "empresas", company.userUid, "clientes");
      const clientesSnap = await getDocs(clientesRef);
      let clienteId = null;
      clientesSnap.forEach(doc => {
        const clienteData = doc.data();
        if (clienteData.nome === formEntrega.cliente) {
          clienteId = doc.id;
        }
      });
      if (!clienteId) {
        alert("Cliente não encontrado.");
        return false;
      }
      const instrumentosRef = collection(db, "empresas", company.userUid, "clientes", clienteId, "instrumentos");
      const q = query(instrumentosRef, where("numeroSerie", "==", formEntrega.numeroSerie));
      const instrumentosSnap = await getDocs(q);
      if (instrumentosSnap.empty) {
        alert("Nenhum instrumento encontrado com esse número de série.");
        return false;
      }
      const instrumentoDoc = instrumentosSnap.docs[0];
      const instrumentoDocRef = instrumentoDoc.ref;
      await updateDoc(instrumentoDocRef, {
        servicosAnteriores: arrayUnion({
          dataEntrega: formEntrega.dataEntrega || new Date().toISOString().split("T")[0],
          servicoEfetuado: formEntrega.servicoEfetuado,
          upgrades: formEntrega.upgrades,
          outros: formEntrega.outros,
          cordasAplicadas: formEntrega.cordasAplicadas,
          afinacao: formEntrega.afinacao,
          acao12LowE: formEntrega.acao12LowE,
          acao12HighE: formEntrega.acao12HighE,
          acao1Fret: formEntrega.acao1Fret,
          alturaPickups: formEntrega.alturaPickups,
        }),
      });
      alert("Serviço atualizado com sucesso!");
      return true;
    } catch (error) {
      alert("Erro ao guardar setup no Firestore. Verifique a conexão.");
      return false;
    }
  };

  const gerarPDFEntrega = async () => {
    if (!company) {
      alert("A carregar dados da empresa...");
      return;
    }
    const doc = new jsPDF();
    doc.setFillColor(230, 230, 230);
    doc.rect(0, 0, 210, 50, "F");
    if (company.logoBase64) {
      doc.addImage(company.logoBase64, "PNG", 15, 10, 70, 25);
    }
    const direita = 195;
    doc.setFont("helvetica", "bold").setFontSize(14);
    if (company.nomeEmpresa) doc.text(company.nomeEmpresa, direita, 15, { align: "right" });
    doc.setFont("helvetica", "").setFontSize(11);
    let linhaY = 22;
    if (company.morada) {
      doc.text(company.morada, direita, linhaY, { align: "right" }); linhaY += 5;
    }
    const local = `${company.codigoPostal || ""} ${company.localidade || ""}`.trim();
    if (local) { doc.text(local, direita, linhaY, { align: "right" }); linhaY += 5; }
    if (company.contacto) {
      doc.text(`Telefone: ${company.contacto}`, direita, linhaY, { align: "right" }); linhaY += 5;
    }
    if (company.email) {
      doc.text(`Email: ${company.email}`, direita, linhaY, { align: "right" }); linhaY += 5;
    }
    if (company.nif) {
      doc.text(`NIF: ${company.nif}`, direita, linhaY, { align: "right" });
    }
    doc.setFontSize(16).setFont("helvetica", "bold");
    doc.text("Relatório do Guitar Tech", 105, 60, null, null, "center");
    const camposEntrega = {
      cliente: "Cliente",
      numeroServico: "Número de Serviço",
      tipoInstrumento: "Instrumento",
      marca: "Marca",
      modelo: "Modelo",
      numeroSerie: "Número de Série",
      servicoEfetuado: "Serviço efetuado",
      upgrades: "Upgrades",
      outros: "Outros",
      cordasAplicadas: "Cordas aplicadas",
      afinacao: "Afinação",
      acao12LowE: "Ação 12º fret E grave",
      acao12HighE: "Ação 12º fret E aguda",
      acao1Fret: "Ação 1º traste",
      alturaPickups: "Altura dos pickups",
      dataEntrega: "Data de Entrega",
    };
    let y = 75;
    doc.setFontSize(12);
    Object.entries(camposEntrega).forEach(([key, label]) => {
      const valor = formEntrega[key] || "-";
      doc.setFont("helvetica", "bold").text(`${label}:`, 20, y);
      doc.setFont("helvetica", "");
      const linhas = doc.splitTextToSize(valor, 140);
      linhas.forEach((l, i) => doc.text(l, 65, y + i * 7));
      y += linhas.length * 7 + 3;
    });
    y += 15;
    doc.setFont("helvetica", "bold").text("O Guitar Tech", 20, y);
    doc.line(60, y + 2, 150, y + 2);
    doc.setDrawColor(150);
    doc.line(20, 280, 190, 280);
    doc.setFontSize(10).setTextColor(120);
    doc.save(`entrega_${formEntrega.cliente?.replace(/\s+/g, "_")}.pdf`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const sucesso = await guardarSetupNoInstrumento();
    if (sucesso) {
      await gerarPDFEntrega();
    } else {
      alert("Erro ao processar os dados.");
    }
  };

  // Grupo de campos para layout igual ao receção
  const gruposCampos = [
    {
      titulo: "Cliente e Serviço",
      campos: ["cliente", "numeroServico", "dataEntrega"],
    },
    {
      titulo: "Instrumento",
      campos: ["tipoInstrumento", "marca", "modelo", "numeroSerie"],
    },
    {
      titulo: "Serviços e Upgrades",
      campos: ["servicoEfetuado", "upgrades", "outros"],
    },
    {
      titulo: "Setup Final",
      campos: [
        "cordasAplicadas",
        "afinacao",
        "acao12LowE",
        "acao12HighE",
        "acao1Fret",
        "alturaPickups",
      ],
    },
  ];

  const labelsPersonalizadas = {
    cliente: "Cliente",
    numeroServico: "Número de Serviço",
    tipoInstrumento: "Tipo de Instrumento",
    marca: "Marca",
    modelo: "Modelo",
    numeroSerie: "Número de Série",
    servicoEfetuado: "Serviço efetuado",
    upgrades: "Upgrades",
    outros: "Outros",
    cordasAplicadas: "Cordas aplicadas",
    afinacao: "Afinação",
    acao12LowE: "Ação 12º fret E grave",
    acao12HighE: "Ação 12º fret E aguda",
    acao1Fret: "Ação 1º traste",
    alturaPickups: "Altura dos pickups",
    dataEntrega: "Data de Entrega",
  };

  return (
    <div className="max-w-4xl mx-auto p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl md:text-3xl font-bold text-slate-900 text-center">
          Entrega de Instrumento
        </h1>
      </div>
      <form onSubmit={handleSubmit}>
        <div className="space-y-6">
          {gruposCampos.map((grupo) => (
            <SectionCard title={grupo.titulo} key={grupo.titulo}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {grupo.campos.map((campo) => {
                  const label = labelsPersonalizadas[campo] || campo;
                  const isTextarea = ["servicoEfetuado", "upgrades", "outros"].includes(campo);
                  const isDate = campo === "dataEntrega";
                  // Campo dropdown para númeroServico:
                  if (campo === "numeroServico") {
                    return (
                      <div key={campo} className="flex flex-col relative">
                        <label htmlFor={campo} className="mb-2 font-medium text-gray-700">
                          {label}
                        </label>
                        <input
                          ref={numeroServicoInputRef}
                          id={campo}
                          name={campo}
                          value={formEntrega[campo]}
                          onChange={atualizarCampo}
                          onFocus={() => setServDropdownOpen(true)}
                          onBlur={() => setTimeout(() => setServDropdownOpen(false), 150)}
                          className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          placeholder="Selecione ou digite o número de serviço"
                          autoComplete="off"
                          spellCheck={false}
                          disabled={isServicoEntregue}
                        />
                        {/* Dropdown de serviços não entregues */}
                        <PortalDropdown
                          anchorEl={numeroServicoInputRef.current}
                          open={servDropdownOpen && servicosDropdown.length > 0}
                        >
                          {servicosDropdown.map((s) => (
                            <SuggestionItem key={s.numeroServico} onMouseDown={() => selecionarServico(s)}>
                              <div className="flex flex-col">
                                <span className="font-semibold">{s.numeroServico}</span>
                                <span className="text-xs text-gray-600">
                                  {s.cliente} — {s.tipoInstrumento} {s.marca} {s.modelo}
                                </span>
                              </div>
                            </SuggestionItem>
                          ))}
                        </PortalDropdown>
                      </div>
                    );
                  }
                  return (
                    <div key={campo} className="flex flex-col">
                      <label htmlFor={campo} className="mb-2 font-medium text-gray-700">
                        {label}
                      </label>
                      {isTextarea ? (
                        <textarea
                          id={campo}
                          name={campo}
                          value={formEntrega[campo]}
                          onChange={atualizarCampo}
                          rows={3}
                          className="resize-y p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          disabled={isServicoEntregue}
                        />
                      ) : (
                        <input
                          id={campo}
                          name={campo}
                          type={isDate ? "date" : "text"}
                          value={formEntrega[campo]}
                          onChange={atualizarCampo}
                          className="p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          disabled={isServicoEntregue}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          ))}
          <div className="sticky bottom-4">
            <button
              type="submit"
              disabled={!company || isServicoEntregue}
              className={`w-full bg-blue-600 text-white font-semibold py-3 rounded-xl shadow-md ${
                !company || isServicoEntregue ? "bg-gray-400 cursor-not-allowed" : "hover:bg-blue-700"
              }`}
            >
              {company && !isServicoEntregue ? "Guardar e Gerar PDF" : "Serviço já entregue"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
