import type { ConditionIconTarget } from '../../../core/conditions'
import { BUILT_IN_ICON_BOX, BUILT_IN_ICONS, customLetters } from '../render/conditionIcons'
import { useConditionIconUrl } from './useTokenImageUrl'

/**
 * A Condition Icon as the Library's Conditions tab and the Conditions box show it: the uploaded image, the built-in
 * symbol, or a Custom Condition's two letters.
 */
export function IconPreview({ target, icon }: { target: ConditionIconTarget; icon: string | undefined }) {
  const url = useConditionIconUrl(icon)
  if (icon) return url ? <img className="condition-icon-preview" src={url} alt="" /> : <span className="condition-icon-preview" />
  if (target.kind === '5e') {
    return (
      <svg className="condition-icon-preview" viewBox={`0 0 ${BUILT_IN_ICON_BOX} ${BUILT_IN_ICON_BOX}`} aria-hidden>
        <path fill="currentColor" d={BUILT_IN_ICONS[target.condition].path} />
      </svg>
    )
  }
  return (
    <span className="condition-icon-preview letters" aria-hidden>
      {customLetters(target.name)}
    </span>
  )
}
