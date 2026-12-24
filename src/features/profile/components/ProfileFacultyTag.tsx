interface ProfileFacultyTagProps {
  career: string | null | undefined
  facultyName: string | null | undefined
}

export function ProfileFacultyTag({ career, facultyName }: ProfileFacultyTagProps) {
  if (!career && !facultyName) return null

  return (
    <p className="mx-5 mt-2 mb-0 text-[13px] leading-snug text-[var(--profile-quiet)]">
      {[career, facultyName].filter(Boolean).join(' · ')}
    </p>
  )
}
