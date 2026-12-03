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
