// Recebe a foto de uma planta nova enviada pela Tia Ana, guarda no Vercel Blob
// e manda um aviso pelo ntfy (com a foto anexada).
import { put, list } from "@vercel/blob";

// Só estas plantas podem receber foto (as mesmas da lista DESEJOS no index.html).
const PLANTAS = {
  orquidea: "Orquídea",
  begonia: "Begônia-maculata",
  costela: "Costela-de-adão",
  calathea: "Calathea",
  azaleia: "Azaleia",
  camelia: "Camélia",
  teste: "Teste do sistema"
};
const LIMITE = 4 * 1024 * 1024; // 4 MB depois de decodificada
const PREFIXO = "desejos/";

const json = (dados, status = 200) =>
  new Response(JSON.stringify(dados), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });

// Quais plantas já têm foto recebida (para o card mostrar "Foto recebida").
export async function GET() {
  try {
    const { blobs } = await list({ prefix: PREFIXO, limit: 1000 });
    const recebidas = [...new Set(
      blobs.map(b => b.pathname.slice(PREFIXO.length).split("-")[0]).filter(id => id in PLANTAS && id !== "teste")
    )];
    return json({ recebidas });
  } catch (e) {
    console.error("listar", e);
    return json({ recebidas: [] });
  }
}

export async function POST(request) {
  let dados;
  try { dados = await request.json(); } catch { return json({ erro: "Pedido inválido." }, 400); }

  const id = String(dados?.id || "");
  if (!(id in PLANTAS)) return json({ erro: "Planta desconhecida." }, 400);

  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dados?.imagem || ""));
  if (!m) return json({ erro: "A foto precisa ser uma imagem." }, 400);
  const bytes = Buffer.from(m[1], "base64");
  if (bytes.length < 1000 || bytes.length > LIMITE) return json({ erro: "A foto está grande ou pequena demais." }, 400);
  // confere a assinatura de um JPEG de verdade
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return json({ erro: "A foto precisa ser uma imagem." }, 400);

  const blob = await put(`${PREFIXO}${id}-${Date.now()}.jpg`, bytes, {
    access: "public",
    contentType: "image/jpeg",
    addRandomSuffix: true
  });

  const topico = process.env.NTFY_TOPIC;
  if (topico) {
    try {
      const r = await fetch("https://ntfy.sh/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          topic: topico,
          title: id === "teste" ? "Teste: o aviso está funcionando" : "A Tia Ana conseguiu uma planta nova!",
          message: `${PLANTAS[id]}: chegou foto pelo site. Toque para ver.`,
          tags: ["seedling"],
          attach: blob.url,
          filename: `${id}.jpg`,
          click: blob.url
        })
      });
      if (!r.ok) console.error("ntfy", r.status, await r.text());
    } catch (e) {
      console.error("ntfy", e);
    }
  } else {
    console.error("NTFY_TOPIC não configurado");
  }

  return json({ ok: true });
}
