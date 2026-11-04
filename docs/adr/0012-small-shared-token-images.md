# Token Images are shrunk and shared to keep Project files small

_Limits the cost noted in ADR-0005._

A Project copies the Token Images it uses into its `.dndsplit` file (ADR-0005), which could make files grow with every monster. A Token is at most 4 inches across on the Player Display, so a large image adds nothing. The app shrinks a Token Image to at most 512 px on its longest side and stores it as WebP when it enters the Library. The Library and each Project store one image per Stat Block, however many Tokens use it. Saving a Project drops images that no Token uses any more. Fifty different monsters then add roughly 2 to 3 MB, against the 5 to 20 MB a Map image usually takes.
