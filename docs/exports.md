# Running a pipeline outside Qelvo

Open **Studio → Versions** and choose **Export** on a ready version. Save a new version first if you edited the configuration. The downloads contain executable code, the saved configuration, prompt and source names. Review those before sharing. Private documents, saved API credentials and model weights are excluded.

![Export options](screens/export.png)

## Python script

Install uv. Create a folder named `documents` in your working directory. Place the original files there with their exact names and contents. The script lists their names and SHA-256 hashes in SOURCES. Use the name of the file you downloaded in place of qelvo-v1.py.

```sh
uv run --script qelvo-v1.py "What is the return policy?"
```

Use `--documents PATH` for a different directory. The script declares Python 3.12 and its direct dependencies. It verifies the files, parses them, rebuilds the index and prints JSON with the answer, sources and retrieval trace. Scanned PDFs need Tesseract. Selected public model revisions download on first use and are cached under .data/models. Set MODEL_DIR to reuse an existing cache.

## Jupyter notebook

Use a Python 3.12 kernel and a working directory with the same documents folder. In a fresh environment, uncomment and run the install cell, then restart the kernel. Run the cells in order. Change the example question and rerun the last two cells to try a different query without reindexing. If you change chunking or model settings, rebuild the index first.

Clear notebook outputs before sharing. Execution can add private text and answers to the notebook.

## Provider-backed versions

The Python and notebook downloads default to blocking external generation. Set PROVIDER_KEY in your environment for the saved model. Add `--allow-provider` when running the script or set `allow_provider = True` in the question cell. This sends the question and retrieved context to the configured provider. Charges may apply. Local extractive versions need no key.

## FastAPI project

Use the included README for document ingestion, the smoke test, Docker and serving credentials. The ZIP includes a separate project with JSON and YAML settings. Supply the matching source files yourself. The single-file exports additionally verify source hashes.

## Reproduce the local export checks

After installing the repository and downloading models, run the following command to validate the notebook, execute it in a real Jupyter kernel, and run the Python script in its own uv environment. It uses a generated sample passage and local inference.

```sh
uv run --with nbformat --with nbclient --with ipykernel python -m scripts.check_notebook
```
