import { GraduationCap } from 'lucide-react'

interface ProfileFacultyTagProps {
  career: string | null | undefined
  facultyName: string | null | undefined
}

export function ProfileFacultyTag({ career, facultyName }: ProfileFacultyTagProps) {
  if (!career && !facultyName) return null

  return (
    <div className="mx-5 mt-3.5 flex items-start gap-3">
      <span
        aria-hidden="true"
        className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--profile-wash)] text-[var(--profile-red)]"
      >
        <GraduationCap size={16} strokeWidth={1.9} />
      </span>
      <div className="min-w-0">
        {career ? (
          <>
            <p className="m-0 text-[13.5px] font-semibold leading-snug text-[var(--profile-ink)]">
              {career}
            </p>
            {facultyName && (
              <p className="m-0 mt-0.5 text-[12.5px] leading-snug text-[var(--profile-quiet)]">
                {facultyName}
              </p>
            )}
          </>
        ) : (
          <p className="m-0 pt-1.5 text-[13.5px] font-medium leading-snug text-[var(--profile-ink)]">
            {facultyName}
          </p>
        )}
      </div>
    </div>
  )
}
