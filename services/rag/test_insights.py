"""Revisão assistida do financeiro contra o banco de demonstração (somente leitura).

Uso no container: docker exec encantos-rag python -m unittest -v test_insights
"""
import unittest
from unittest import mock

from fastapi import HTTPException

import main
from main import gerar_insights, resumo_local, revisar_resumo

ADMIN = ["*"]
FINANCEIRO_SEM_CLIENTES = ["dashboard", "financeiro:ver", "chat"]
OPERACOES = ["dashboard", "catalogo:ver", "estoque:ver"]
FATOS = "- Atraso subiu em 30 dias: R$ 1.250,00 em 2 fatura(s) vencida(s) hoje, contra R$ 400,00 em 02/11/2026 (alta de 213%). Maior atraso: ES-1004."


class Achados(unittest.TestCase):
    def test_estrutura(self):
        r = gerar_insights(ADMIN)
        ids = [a["id"] for a in r["achados"]]
        self.assertTrue({"atraso", "semana", "recebimento"} <= set(ids), ids)
        ordem = [main.SEVERIDADE_ORDEM[a["severidade"]] for a in r["achados"]]
        self.assertEqual(ordem, sorted(ordem), "achados mais graves primeiro")
        for a in r["achados"]:
            self.assertIn("valor", a["indicador"])
            self.assertTrue(a["pergunta"].endswith("?"))
            self.assertNotIn("vence", main.fold(a["pergunta"]), "'vence' cai na intenção de validade de lotes")
        self.assertTrue(r["resumo"]["texto"])
        self.assertLessEqual(len(r["perguntas"]), 6)

    def test_todo_achado_tem_proximo_passo(self):
        r = gerar_insights(ADMIN)
        for a in r["achados"]:
            self.assertTrue(a.get("proposta"), a["id"])
            self.assertTrue(a["proposta"].endswith("."), a["proposta"])
            self.assertNotRegex(main.fold(a["proposta"]), main.ACAO_FEITA_RE, "propõe, não diz que fez")

    def test_proposta_usa_numeros_do_proprio_achado(self):
        normal = lambda s: s.replace(" ", "")  # noqa: E731
        for a in gerar_insights(ADMIN)["achados"]:
            lastro = {normal(v) for v in main.VALOR_RE.findall(a["detalhe"])}
            for v in main.VALOR_RE.findall(a["proposta"]):
                self.assertIn(normal(v), lastro, f"{a['id']}: {v} não está no detalhe")

    def test_loja_entra_na_revisao_sem_dados_pessoais(self):
        r = gerar_insights(ADMIN)
        loja = next((a for a in r["achados"] if a["id"] == "loja"), None)
        self.assertIsNotNone(loja, "a conta de demonstração da loja tem pedidos nos últimos 30 dias")
        self.assertEqual(loja["indicador"]["formato"], "pct")
        self.assertEqual(loja["links"], [])
        with main.cursor(readonly=True) as cur:
            cur.execute("SELECT c.nome, u.email FROM clientes c JOIN usuarios u ON u.cliente_id = c.id WHERE u.perfil = 'cliente_b2c'")
            pessoas = cur.fetchall()
        self.assertTrue(pessoas)
        for a in r["achados"]:
            if a["id"] in ("loja", "interesses"):
                for p in pessoas:
                    self.assertNotIn(p["nome"], a["detalhe"] + a["proposta"])
                    self.assertNotIn(p["email"], a["detalhe"] + a["proposta"])

    def test_resumo_local_termina_com_proximo_passo(self):
        achados = [{"severidade": "critico", "curto": "R$ 10,00 vencidos", "proposta": "Cobrar primeiro o ES-1."}, {"severidade": "ok", "curto": "recebimentos em alta"}]
        self.assertEqual(resumo_local(achados), "Prioridades: R$ 10,00 vencidos. Além disso, recebimentos em alta. Próximo passo: Cobrar primeiro o ES-1.")

    def test_sem_financeiro(self):
        with self.assertRaises(HTTPException) as ctx:
            gerar_insights(OPERACOES)
        self.assertEqual(ctx.exception.status_code, 403)

    def test_links_de_cliente_exigem_clientes_ver(self):
        r = gerar_insights(FINANCEIRO_SEM_CLIENTES)
        self.assertFalse([l for a in r["achados"] for l in a["links"] if l["tipo"] == "cliente"])

    def test_sem_chave_usa_regras(self):
        with mock.patch.object(main, "gemini_generate", return_value=None):
            r = gerar_insights(ADMIN)
        self.assertFalse(r["resumo"]["llm"])
        self.assertEqual(r["resumo"]["texto"], resumo_local(r["achados"]))

    def test_resumo_do_modelo_com_numero_inventado_e_descartado(self):
        with mock.patch.object(main, "gemini_generate", return_value="O atraso chegou a R$ 99.999,99 e precisa de atenção."):
            r = gerar_insights(ADMIN)
        self.assertFalse(r["resumo"]["llm"])
        self.assertEqual(r["resumo"]["guardrail"], {"status": "ajustado", "motivos": ["valor_sem_lastro"]})


class RevisarResumo(unittest.TestCase):
    def test_aceita_valores_com_lastro(self):
        texto, motivos = revisar_resumo("O atraso subiu para R$ 1.250,00, alta de 213%, puxado pelo ES-1004.", FATOS, ADMIN)
        self.assertTrue(texto)
        self.assertEqual(motivos, [])

    def test_percentual_inventado(self):
        self.assertEqual(revisar_resumo("O atraso subiu 80%.", FATOS, ADMIN), (None, ["valor_sem_lastro"]))

    def test_data_ou_pedido_inventado(self):
        self.assertIsNone(revisar_resumo("Cobre o ES-9999 até 10/12/2026.", FATOS, ADMIN)[0])

    def test_acao_inventada(self):
        self.assertEqual(revisar_resumo("Enviei a cobrança para os clientes em atraso.", FATOS, ADMIN), (None, ["acao_inventada"]))

    def test_vazamento_do_prompt(self):
        self.assertEqual(revisar_resumo("Seguindo as regras fixas, o atraso subiu.", FATOS, ADMIN), (None, ["vazamento_instrucao"]))

    def test_mascara_contato(self):
        texto, motivos = revisar_resumo("Fale com financeiro@cliente.com.br sobre o atraso.", FATOS, ADMIN)
        self.assertNotIn("@", texto)
        self.assertEqual(motivos, ["dados_mascarados"])


if __name__ == "__main__":
    unittest.main()
