# Self-contained Project file

The app saves a Project as one `.dndsplit` file. It is a zip that holds the Project JSON and a copy of the Map image, instead of JSON that points at the image on disk. Moving or renaming the original export never breaks a Project. The cost is larger files and duplicated images.
