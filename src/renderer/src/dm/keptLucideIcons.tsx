import { Cone, MousePointer2 } from 'lucide-react'
import type { ComponentType } from 'react'

/** An interface icon, from either set. */
export type InterfaceIcon = ComponentType<{ size?: number | string; color?: string; className?: string }>

/** Select and Cone stay Lucide: Phosphor's drawings are less clear. At this line width they match Phosphor's regular weight (#363). */
const LINE_WIDTH = 1.5

export const SelectIcon: InterfaceIcon = (props) => <MousePointer2 strokeWidth={LINE_WIDTH} {...props} />

export const ConeIcon: InterfaceIcon = (props) => <Cone strokeWidth={LINE_WIDTH} {...props} />
