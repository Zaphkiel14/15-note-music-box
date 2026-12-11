import { useEffect, useRef } from 'react'

export interface Question {
  title: string
  body: string
  confirm: string
  onConfirm: () => void
}

export default function ConfirmDialog({ question, onClose }: { question: Question; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal()
  }, [])

  return (
    <dialog ref={dialog} className="confirm" aria-labelledby="confirm-title" onClose={onClose}>
      <h2 id="confirm-title">{question.title}</h2>
      <p>{question.body}</p>
      <div className="confirm-actions">
        {/* The safe answer has the focus. */}
        <button type="button" autoFocus onClick={() => dialog.current!.close()}>
          Keep my work
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            question.onConfirm()
            dialog.current!.close()
          }}
        >
          {question.confirm}
        </button>
      </div>
    </dialog>
  )
}
