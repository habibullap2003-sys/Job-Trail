import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import './PasswordInput.css'

function PasswordInput(props) {
  const [isVisible, setIsVisible] = useState(false)

  return (
    <span className="password-input">
      <input {...props} type={isVisible ? 'text' : 'password'} />
      <button
        className="password-input-toggle"
        type="button"
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        aria-pressed={isVisible}
        onClick={() => setIsVisible((visible) => !visible)}
      >
        {isVisible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </button>
    </span>
  )
}

export default PasswordInput
