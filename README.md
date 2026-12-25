# Tiro AR (navegador)

Jogo de tiro em que o cenário é a câmera do celular. Abra o link no Chrome ou no Safari, crie uma sala e mande o convite.

- A imagem da câmera não sai do celular. O reconhecimento de pessoas roda no próprio navegador (MediaPipe).
- Os celulares se falam direto por WebRTC. O servidor público do PeerJS só apresenta um ao outro (e repassa os dados quando a rede não deixa conectar direto).
- Precisa de iOS 16.4 ou mais novo, ou Android com Chrome atualizado.

Licenças: MediaPipe e modelo EfficientDet-Lite0 (Apache 2.0), PeerJS e qrcode-generator (MIT), fonte Jersey 15 (OFL). `model/teste.jpg` usa uma foto da NASA (domínio público) para conferir se o detector funciona no aparelho.
