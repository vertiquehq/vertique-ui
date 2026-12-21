import { pseudo } from '@vertique/ui-testing'
import { failures, withOverrides, type Palette } from '@vertique/ui-testing/palette'

if (pseudo('Save') !== '[Sávé ··]') throw new Error('Unexpected pseudo-localized label')

const palette: Palette = withOverrides({})
if (failures(palette).length) throw new Error('Default palette failed the contrast check')
const invisible = withOverrides({ ink: palette.bg })
if (!failures(invisible).some(line => line.includes('ink on bg'))) {
  throw new Error('The contrast check missed invisible text')
}
