.PHONY: run test check briefs export neo4j neo4j-stop

PYTHON ?= python3
# Neo4j Community kurulum klasörü ve Java 21 (gerekirse komut satırından değiştirilebilir)
NEO4J_HOME ?= $(HOME)/neo4j/neo4j-community-2026.10.2
JAVA_HOME ?= $(HOME)/.jdk/Contents/Home

# Uygulamayı http://localhost:8080 adresinde başlatır
run:
	$(PYTHON) -m godmode

# Otomatik doğrulama testleri
test:
	$(PYTHON) tests/test_decision_science.py

# Python dosyalarının sözdizimi kontrolü
check:
	$(PYTHON) -m compileall -q godmode tests

# Gerçek kayıtlar için karar raporlarını yeniden üretir (varsayılan: Groq)
briefs:
	$(PYTHON) -m godmode briefs 1 2 3 4

# Veri setlerini ve analiz tablolarını data/datasets/ altına aktarır
export:
	$(PYTHON) -m godmode export

# Bilgi grafiği veritabanını (Neo4j) başlatır ve durdurur
neo4j:
	JAVA_HOME=$(JAVA_HOME) $(NEO4J_HOME)/bin/neo4j start

neo4j-stop:
	JAVA_HOME=$(JAVA_HOME) $(NEO4J_HOME)/bin/neo4j stop
