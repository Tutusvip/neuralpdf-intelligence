import logging
import os
import time
from deep_translator import GoogleTranslator
from docx import Document
from pdf2docx import Converter

logger = logging.getLogger(__name__)
translator = GoogleTranslator(source='auto', target='pt')

RETRY_BACKOFF_SECONDS = [1, 2, 4]


def _with_retry(fn, *args, **kwargs):
    """Runs fn(*args, **kwargs), retrying with backoff before giving up."""
    last_error = None
    for attempt, delay in enumerate([0] + RETRY_BACKOFF_SECONDS):
        if delay:
            time.sleep(delay)
        try:
            return fn(*args, **kwargs), None
        except Exception as e:
            last_error = e
    return None, last_error


def translate_text(text: str) -> str:
    if not text or not text.strip():
        return text
    result, error = _with_retry(translator.translate, text)
    if error:
        logger.warning("Erro ao traduzir trecho após %d tentativas: %s", len(RETRY_BACKOFF_SECONDS) + 1, error)
        return text
    return result if result is not None else text

def translate_docx(input_path: str, output_path: str, progress_callback=None):
    doc = Document(input_path)
    
    # 1. Collect all runs and their spaces
    text_items = []
    
    for p in doc.paragraphs:
        if p.style and p.style.name in ['Source Code', 'Code', 'Preformatted Text']:
            continue
        for run in p.runs:
            original = run.text
            if original.strip():
                leading = original[:len(original) - len(original.lstrip())]
                trailing = original[len(original.rstrip()):]
                text_items.append({
                    'run': run, 
                    'text': original.strip(),
                    'leading': leading,
                    'trailing': trailing
                })
            
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    if p.style and p.style.name in ['Source Code', 'Code', 'Preformatted Text']:
                        continue
                    for run in p.runs:
                        original = run.text
                        if original.strip():
                            leading = original[:len(original) - len(original.lstrip())]
                            trailing = original[len(original.rstrip()):]
                            text_items.append({
                                'run': run, 
                                'text': original.strip(),
                                'leading': leading,
                                'trailing': trailing
                            })
                        
    total_elements = len(text_items)
    
    if progress_callback:
        progress_callback(5, f"Extraídos {total_elements} elementos de texto para tradução.")
        
    # 2. Batch Translation (limit by character length to avoid 500 HTTP API Errors)
    batches = []
    current_batch = []
    current_len = 0
    max_chars_per_batch = 4000
    
    for item in text_items:
        t_len = len(item['text'])
        if current_len + t_len > max_chars_per_batch and current_batch:
            batches.append(current_batch)
            current_batch = [item]
            current_len = t_len
        else:
            current_batch.append(item)
            current_len += t_len
            
    if current_batch:
        batches.append(current_batch)
        
    processed_batches = 0
    failed_batches = 0
    for i, batch in enumerate(batches):
        texts_to_translate = [item['text'] for item in batch]

        translated_texts, error = _with_retry(translator.translate_batch, texts_to_translate)
        if error:
            logger.warning("Erro no batch %d após %d tentativas: %s", i, len(RETRY_BACKOFF_SECONDS) + 1, error)
            translated_texts = texts_to_translate  # Fallback to original
            failed_batches += 1


        # 3. Apply translations back
        for j, item in enumerate(batch):
            translated_text = translated_texts[j] if translated_texts and j < len(translated_texts) and translated_texts[j] else item['text']
            
            # Restore spacing
            final_text = item['leading'] + translated_text + item['trailing']
            
            # Put translated text back in its specific run
            item['run'].text = final_text
                    
        processed_batches += 1
        if progress_callback:
            percent = 5 + int((processed_batches / len(batches)) * 90) if len(batches) > 0 else 95
            progress_callback(min(percent, 95), f"Traduzindo lote {processed_batches} de {len(batches)}...")

    doc.save(output_path)
    if progress_callback:
        if failed_batches:
            progress_callback(100, f"Concluído com {failed_batches} trecho(s) não traduzido(s) (mantidos no idioma original)")
        else:
            progress_callback(100, "Concluído")
    return output_path

def translate_pdf_to_docx(input_path: str, output_path: str, progress_callback=None):
    temp_docx = input_path + ".temp.docx"
    
    try:
        if progress_callback:
            progress_callback(5, "Convertendo PDF para Word...")
            
        # 1. Convert PDF to DOCX
        cv = Converter(input_path)
        cv.convert(temp_docx)
        cv.close()
        
        if progress_callback:
            progress_callback(20, "Iniciando tradução do conteúdo...")
            
        # 2. Translate DOCX
        # Note: We can pass a wrapped callback to offset the progress
        def wrapped_callback(percent, msg):
            if progress_callback:
                # Map 0-100% of docx translation to 20-100% of total process
                total_percent = 20 + int(percent * 0.8)
                progress_callback(total_percent, msg)
                
        translate_docx(temp_docx, output_path, progress_callback=wrapped_callback)
    finally:
        if os.path.exists(temp_docx):
            os.remove(temp_docx)
        
    return output_path

def translate_md_to_docx(input_path: str, output_path: str, progress_callback=None):
    import pypandoc
    from app.core.abnt_template import generate_abnt_template

    temp_docx = input_path + ".temp.docx"
    try:
        if progress_callback:
            progress_callback(5, "Convertendo Markdown para Word (Padrão ABNT)...")
            
        # Gera (ou reutiliza) o template ABNT para servir de referência visual
        ref_doc = generate_abnt_template()
        
        # O Pandoc vai converter o MD para DOCX preservando as tabelas e aplicando os estilos do ref_doc
        pypandoc.convert_file(
            input_path,
            'docx',
            outputfile=temp_docx,
            extra_args=[
                f'--reference-doc={ref_doc}',
                '--toc',
                '--number-sections'
            ]
        )
        
        if progress_callback:
            progress_callback(20, "Iniciando tradução do conteúdo...")
            
        def wrapped_callback(percent, msg):
            if progress_callback:
                total_percent = 20 + int(percent * 0.8)
                progress_callback(total_percent, msg)
                
        translate_docx(temp_docx, output_path, progress_callback=wrapped_callback)
    except Exception as e:
        logger.error("Erro na conversão MD -> DOCX via Pandoc: %s", e)
        raise e
    finally:
        if os.path.exists(temp_docx):
            try: os.remove(temp_docx)
            except: pass

    return output_path

def extract_text_from_docx(path: str) -> str:
    """Plain-text dump of a translated .docx, for indexing (search/chat) -
    same paragraph/table walk as translate_docx, minus the per-run
    replacement since we only need the text here."""
    doc = Document(path)
    parts = [p.text for p in doc.paragraphs if p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                if cell.text.strip():
                    parts.append(cell.text)
    return "\n".join(parts)
