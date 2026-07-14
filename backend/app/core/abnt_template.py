import os
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH

def generate_abnt_template(output_path="app/core/reference_abnt.docx"):
    """
    Generates a DOCX file with ABNT standard styles to be used as a reference template by Pandoc.
    """
    # Ensure directory exists
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    
    if os.path.exists(output_path):
        return output_path
        
    document = Document()
    styles = document.styles

    # ABNT Font Configuration
    for style_name in ['Normal', 'Heading 1', 'Heading 2', 'Heading 3', 'Heading 4']:
        if style_name in styles:
            style = styles[style_name]
            font = style.font
            font.name = 'Arial'
            
            if style_name == 'Normal':
                font.size = Pt(12)
                # Justified text, 1.5 spacing, 1.25cm first line indent
                style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                style.paragraph_format.line_spacing = 1.5
                style.paragraph_format.first_line_indent = Inches(0.49) 
            else:
                # Headings: 12pt, Bold, 1.5 spacing
                font.size = Pt(12)
                font.bold = True
                style.paragraph_format.line_spacing = 1.5
                style.paragraph_format.space_after = Pt(12)

    # Force Table to use a professional Enterprise style
    try:
        # Padrão corporativo/empresarial com cabeçalho escuro e linhas zebradas
        table_style = styles['Medium Shading 1 Accent 1']
        table_style.name = 'Table'
    except KeyError:
        try:
            table_style = styles['Table Grid']
            table_style.name = 'Table'
        except KeyError:
            pass

    # Delete existing template if it exists so Pandoc is forced to use the new one
    if os.path.exists(output_path):
        try:
            os.remove(output_path)
        except:
            pass

    # Note: Pandoc uses this document strictly for style extraction.
    document.save(output_path)
    return output_path

if __name__ == "__main__":
    path = generate_abnt_template()
    print(f"Template gerado em: {path}")
