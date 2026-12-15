import '@mantine/tiptap/styles.css'
import { RichTextEditor } from '@mantine/tiptap'
import TextAlign from '@tiptap/extension-text-align'
import { TableKit } from '@tiptap/extension-table'
import { useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect } from 'react'

/**
 * Radiology (15-Dec): the report editor — headings, bold / italic / underline, lists, alignment,
 * tables, undo. Loaded only on the screens that write reports (it is large). The server keeps
 * only this formatting, so what is typed is what prints.
 */
export default function RichEditor({
  value,
  onChange,
  editable = true,
  minHeight = 320,
  label,
}: {
  value: string
  onChange: (html: string) => void
  editable?: boolean
  minHeight?: number
  label?: string
}) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: false }), TextAlign.configure({ types: ['heading', 'paragraph'] }), TableKit.configure({ table: { resizable: false } })],
    content: value,
    editable,
    immediatelyRender: true,
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
  })
  // A template picked, or another report opened: the new text replaces what is shown.
  useEffect(() => {
    // React's strict mode re-runs effects with an editor already destroyed: leave that one alone.
    if (!editor || editor.isDestroyed) return
    const now = editor.isEmpty ? '' : editor.getHTML()
    if (value !== now) editor.commands.setContent(value || '', { emitUpdate: false })
  }, [editor, value])
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(editable, false)
  }, [editor, editable])

  return (
    <RichTextEditor editor={editor} aria-label={label ?? 'Report'}>
      {editable && (
        <RichTextEditor.Toolbar sticky stickyOffset={0}>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.Bold />
            <RichTextEditor.Italic />
            <RichTextEditor.Underline />
            <RichTextEditor.Strikethrough />
            <RichTextEditor.ClearFormatting />
          </RichTextEditor.ControlsGroup>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.H2 />
            <RichTextEditor.H3 />
            <RichTextEditor.H4 />
          </RichTextEditor.ControlsGroup>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.BulletList />
            <RichTextEditor.OrderedList />
            <RichTextEditor.Hr />
          </RichTextEditor.ControlsGroup>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.AlignLeft />
            <RichTextEditor.AlignCenter />
            <RichTextEditor.AlignRight />
            <RichTextEditor.AlignJustify />
          </RichTextEditor.ControlsGroup>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.TableInsert />
            <RichTextEditor.TableRowAfter />
            <RichTextEditor.TableColumnAfter />
            <RichTextEditor.TableRowDelete />
            <RichTextEditor.TableColumnDelete />
            <RichTextEditor.TableDelete />
          </RichTextEditor.ControlsGroup>
          <RichTextEditor.ControlsGroup>
            <RichTextEditor.Undo />
            <RichTextEditor.Redo />
          </RichTextEditor.ControlsGroup>
        </RichTextEditor.Toolbar>
      )}
      <RichTextEditor.Content style={{ minHeight }} />
    </RichTextEditor>
  )
}
